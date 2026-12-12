/* print-kit.js — Markdown to a print-ready PDF, through typst. Zero npm dependencies.
 *
 * WHY TYPST AND NOT A HEADLESS BROWSER. A browser prints a web page: margins are the
 * page's margins, page breaks land where the layout happens to overflow, and the same
 * document prints differently on two machines. typst lays out a document: A4 or A5 or
 * Letter, a gutter, running heads, page numbers, widow and orphan control, and the
 * same bytes out of the same input. It is one static binary, so a kit can call it and
 * nothing else has to be installed. (P0-09 measured it: 164 ms for two pages, Hindi and
 * Gujarati render with no tofu.)
 *
 * WHAT IT IS. `render(markdown, opts)` writes the .typ source, calls typst, and hands
 * back the PDF bytes. `document(markdown, opts)` gives you the .typ source alone, which
 * is what you want when a repo keeps the intermediate. `pageCount(pdf)` and
 * `check()` are there so a caller can fail loudly instead of shipping a one-page file.
 *
 * WHAT IT DOES NOT DO. It is not a CommonMark implementation and does not pretend to
 * be: headings, paragraphs, emphasis, code (inline and fenced), lists (nested),
 * blockquotes, tables, rules and links — the shapes a printed document is made of.
 * Images are not fetched, footnotes are not collected, and a reference-style link is
 * text. Anything it does not understand is printed as text rather than dropped.
 *
 * PolyForm Noncommercial 1.0.0. (c) 2026 Dr Sohil Momin.
 */
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const VERSION = "1.0.0";

const PAGE_SIZES = {
  a4: [210, 297],
  a5: [148, 210],
  a6: [105, 148],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
  b5: [176, 250],
};

/* Everything typst reads as markup, escaped. A document that prints its own source
   must not turn a `#` in the text into a function call. */
function esc(text) {
  return String(text == null ? "" : text)
    .replace(/\\/g, "\\\\")
    .replace(/([#*_$`<>@\[\]])/g, "\\$1");
}

function inline(text) {
  /* Parse first, escape second. Escaping the whole line first is what turned
     "**bold**" into \*\*bold\*\*, which the emphasis patterns then read as literal
     asterisks and typst printed as \_\_bold\_\_ — the markup survived into the page. */
  const src = String(text == null ? "" : text);
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src[i] === "`") {
      const end = src.indexOf("`", i + 1);
      if (end > i) {
        out += "`" + src.slice(i + 1, end).replace(/`/g, "") + "`";
        i = end + 1;
        continue;
      }
    }
    if (src.startsWith("**", i)) {
      const end = src.indexOf("**", i + 2);
      if (end > i + 1) {
        out += `*${esc(src.slice(i + 2, end))}*`;
        i = end + 2;
        continue;
      }
    }
    if (src[i] === "*") {
      const end = src.indexOf("*", i + 1);
      if (end > i + 1) {
        out += `_${esc(src.slice(i + 1, end))}_`;
        i = end + 1;
        continue;
      }
    }
    if (src[i] === "[") {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(src.slice(i));
      if (m) {
        out += `${esc(m[1])} (${esc(m[2])})`;
        i += m[0].length;
        continue;
      }
    }
    out += esc(src[i]);
    i++;
  }
  return out;
}

function tableToTypst(rows) {
  const width = Math.max(...rows.map((r) => r.length));
  const cells = rows.map((row) => {
    const padded = [];
    for (let i = 0; i < width; i++) padded.push(inline(row[i] == null ? "" : row[i]));
    return padded;
  });
  const head = cells[0];
  const body = cells.slice(1);
  const columns = `(${new Array(width).fill("1fr").join(", ")},)`;
  const lines = [
    `#table(`,
    `  columns: ${columns},`,
    `  inset: 6pt,`,
    `  stroke: 0.4pt + luma(190),`,
    `  align: (left + horizon,),`,
    `  table.header(${head.map((c) => `[${c}]`).join(", ")}),`,
  ];
  for (const row of body) lines.push(`  ${row.map((c) => `[${c}]`).join(", ")},`);
  lines.push(`)`);
  return lines.join("\n");
}

function splitRow(line) {
  return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
}

/* Markdown (the subset above) → typst source, without the preamble. */
function body(markdown) {
  const lines = String(markdown == null ? "" : markdown).replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  let inFence = false;
  let fence = [];
  let listStack = [];

  const closeLists = (indent) => {
    while (listStack.length && listStack[listStack.length - 1] > indent) {
      out.push("");
      listStack.pop();
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*```/.test(line)) {
      if (!inFence) {
        inFence = true;
        fence = [];
      } else {
        inFence = false;
        out.push("```");
        out.push(...fence);
        out.push("```");
        out.push("");
      }
      i++;
      continue;
    }
    if (inFence) {
      fence.push(line);
      i++;
      continue;
    }

    if (!line.trim()) {
      out.push("");
      i++;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      closeLists(0);
      out.push(`${"=".repeat(heading[1].length)} ${inline(heading[2])}`);
      out.push("");
      i++;
      continue;
    }

    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(line)) {
      closeLists(0);
      out.push("#line(length: 100%, stroke: 0.6pt + luma(160))");
      out.push("");
      i++;
      continue;
    }

    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const row = splitRow(lines[i]);
        if (!row.every((c) => /^:?-{2,}:?$/.test(c) || c === "")) rows.push(row);
        i++;
      }
      if (rows.length) {
        closeLists(0);
        out.push(tableToTypst(rows));
        out.push("");
      }
      continue;
    }

    if (/^\s*>/.test(line)) {
      closeLists(0);
      const quoted = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoted.push(inline(lines[i].replace(/^\s*>\s?/, "")));
        i++;
      }
      out.push(`#quote(block: true, attribution: none)[${quoted.join(" ")}]`);
      out.push("");
      continue;
    }

    const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (item) {
      const indent = item[1].length;
      closeLists(indent);
      if (!listStack.length || listStack[listStack.length - 1] < indent) listStack.push(indent);
      const depth = Math.max(0, listStack.length - 1);
      const ordered = /\d/.test(item[2]);
      // typst nests a list by indenting its items, so the depth has to be in the source
      out.push(`${"  ".repeat(depth)}${ordered ? "+" : "-"} ${inline(item[3])}`);
      i++;
      continue;
    }

    closeLists(0);
    out.push(inline(line.trim()));
    i++;
    continue;
  }

  if (inFence) {
    out.push("```");
    out.push(...fence);
    out.push("```");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const MM_PER_PT = 72 / 25.4;

function preamble(opts) {
  const o = opts || {};
  const size = String(o.size || "a4").toLowerCase();
  const dims = PAGE_SIZES[size] || PAGE_SIZES.a4;
  const margin = Number(String(o.margin || "20mm").replace(/[^0-9.]/g, "")) || 20;
  const font = o.font || "Libertinus Serif";
  const numbering = o.pageNumbers === false ? "" : "#set page(numbering: \"1 / 1\")";
  const head = o.header ? `#set page(header: align(right)[${esc(o.header)}])` : "";
  const title = o.title ? `#align(center)[#text(size: 20pt, weight: "bold")[${esc(o.title)}]]\n#v(1em)\n` : "";
  const lang = o.lang ? `#set text(lang: "${String(o.lang).replace(/[^a-z-]/gi, "")}")` : "";

  return [
    `// generated by print-kit ${VERSION} — do not edit; edit the markdown`,
    `#set document(title: "${String(o.title || "document").replace(/"/g, "'")}")`,
    `#set page(`,
    `  paper: "${size}",`,
    `  width: ${dims[0]}mm,`,
    `  height: ${dims[1]}mm,`,
    `  margin: (x: ${margin}mm, y: ${Math.max(12, margin - 4)}mm),`,
    `)`,
    numbering,
    head,
    `#set text(font: ("${font}", "DejaVu Serif"), size: ${Number(o.size_pt || 11)}pt)`,
    lang,
    `#set par(justify: ${o.justify === false ? "false" : "true"}, leading: 0.65em)`,
    `// typst 0.13 has no par(costs:) — widows and orphans are handled by the
    // layout engine; the comment stays so nobody adds the line back`,

    `#set heading(numbering: "${o.numbering || "1.1"}")`,
    `#show heading: it => { it; v(0.4em) }`,
    "",
    title,
  ].filter(Boolean).join("\n");
}

function document(markdown, opts) {
  return `${preamble(opts)}\n${body(markdown)}\n`;
}

function binary(explicit) {
  if (explicit) return explicit;
  if (process.env.PRINT_KIT_TYPST) return process.env.PRINT_KIT_TYPST;
  const local = path.join(__dirname, "bin", process.platform === "win32" ? "typst.exe" : "typst");
  if (fs.existsSync(local)) return local;
  return "typst";
}

function check(exe) {
  const bin = binary(exe);
  const run = spawnSync(bin, ["--version"], { encoding: "utf8" });
  if (run.error || run.status !== 0) {
    return { ok: false, bin, error: (run.error && run.error.message) || (run.stderr || "").trim() || "typst not found" };
  }
  return { ok: true, bin, version: (run.stdout || "").trim().split(" ")[1] || (run.stdout || "").trim() };
}

/* Render markdown to PDF bytes. Throws with typst's own message if it fails: a
   compiler error is more useful than "render failed". */
function render(markdown, opts) {
  const o = opts || {};
  const info = check(o.typst);
  if (!info.ok) {
    throw new Error(
      `print-kit needs the typst binary (${info.bin}): ${info.error}\n` +
      "Install it (https://typst.app, or put it in print-kit/bin/) or set PRINT_KIT_TYPST."
    );
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "print-kit-"));
  const source = path.join(dir, "doc.typ");
  const target = path.join(dir, "doc.pdf");
  fs.writeFileSync(source, document(markdown, o), "utf8");
  const run = spawnSync(info.bin, ["compile", "--root", dir, source, target], { encoding: "utf8" });
  if (run.status !== 0) {
    const why = ((run.stderr || "") + (run.stdout || "")).trim();
    throw new Error(`typst refused the document:\n${why}\n\nSource kept at ${source}`);
  }
  const pdf = fs.readFileSync(target);
  if (o.keepSource) return { pdf, typst: source, bin: info.bin, version: info.version };
  fs.rmSync(dir, { recursive: true, force: true });
  return { pdf, bin: info.bin, version: info.version };
}

/* Page count without a PDF parser: typst renders one PNG per page, so counting the
   files it wrote is the count. Cheap, and it cannot disagree with the document. */
function pageCount(markdown, opts) {
  const info = check((opts || {}).typst);
  if (!info.ok) throw new Error(`print-kit needs typst: ${info.error}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "print-kit-count-"));
  const source = path.join(dir, "doc.typ");
  fs.writeFileSync(source, document(markdown, opts), "utf8");
  const run = spawnSync(info.bin, ["compile", "--root", dir, "--format", "png", source, path.join(dir, "p{p}.png")], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`typst refused the document:\n${((run.stderr || "") + (run.stdout || "")).trim()}`);
  const pages = fs.readdirSync(dir).filter((f) => /^p\d+\.png$/.test(f)).length;
  fs.rmSync(dir, { recursive: true, force: true });
  return pages;
}

/* ---- CLI ---- */
function main(argv) {
  const args = argv.slice(2);
  if (!args.length || args[0] === "--help" || args[0] === "-h") {
    console.log([
      "print-kit — Markdown to a print-ready PDF, through typst",
      "",
      "  node print-kit.js in.md -o out.pdf [--size a4|a5|letter] [--margin 20]",
      "                                      [--font 'Libertinus Serif'] [--title 'Report']",
      "                                      [--header 'Draft'] [--no-page-numbers]",
      "  node print-kit.js --check           what typst is this?",
      "  node print-kit.js --typst in.md     print the .typ source instead of a PDF",
      "",
      `print-kit ${VERSION}`,
    ].join("\n"));
    return 0;
  }
  if (args[0] === "--check") {
    const info = check();
    console.log(info.ok ? `print-kit ${VERSION} · typst ${info.version} at ${info.bin}` : `print-kit ${VERSION} · typst MISSING: ${info.error}`);
    return info.ok ? 0 : 1;
  }
  const source = args[0];
  const opts = { pageNumbers: true };
  let out = source.replace(/\.(md|markdown|txt)$/i, "") + ".pdf";
  let asTypst = false;
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" || a === "--out") out = args[++i];
    else if (a === "--size") opts.size = args[++i];
    else if (a === "--margin") opts.margin = args[++i];
    else if (a === "--font") opts.font = args[++i];
    else if (a === "--title") opts.title = args[++i];
    else if (a === "--header") opts.header = args[++i];
    else if (a === "--lang") opts.lang = args[++i];
    else if (a === "--no-page-numbers") opts.pageNumbers = false;
    else if (a === "--typst") asTypst = true;
    else if (a === "--numbering") opts.numbering = args[++i];
  }
  let md;
  try {
    md = fs.readFileSync(source, "utf8");
  } catch (e) {
    console.error(`print-kit: cannot read ${source}: ${e.message}`);
    return 2;
  }
  if (asTypst) {
    process.stdout.write(document(md, opts));
    return 0;
  }
  try {
    const { pdf } = render(md, opts);
    fs.writeFileSync(out, pdf);
    console.log(`${out} — ${(pdf.length / 1024).toFixed(0)} KB`);
    return 0;
  } catch (e) {
    console.error(e.message);
    return 1;
  }
}

module.exports = { VERSION, PAGE_SIZES, esc, inline, body, document, render, pageCount, check, binary };

if (require.main === module) process.exit(main(process.argv));
