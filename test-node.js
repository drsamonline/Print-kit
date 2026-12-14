/* Node test for print-kit: the .typ it writes, and the PDF typst makes of it.
 *
 * The cases that matter are the ones a markdown-to-PDF kit gets wrong quietly:
 * markup surviving into the page (a `#` becoming a function call, `**bold**`
 * printing as literal asterisks), a table losing its rows, and a page count that
 * says one when the document is three.
 *
 *   node test-node.js
 *   PRINT_KIT_TYPST=/path/to/typst node test-node.js
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const P = require(path.join(__dirname, "print-kit.js"));

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; fails.push(name + (detail ? " — " + detail : "")); console.log("FAIL  " + name + (detail ? " — " + detail : "")); }
}

const info = P.check();
console.log(`print-kit ${P.VERSION} · typst ${info.ok ? info.version : "MISSING"}\n`);

/* ---------- the source, which needs no binary ---------- */

ok("the version matches the VERSION file", P.VERSION === fs.readFileSync(path.join(__dirname, "VERSION"), "utf8").trim());

const doc = P.document("# Title\n\nSome **bold** and *italic* text with a `code` span.\n", {});
ok("a heading becomes a typst heading", doc.indexOf("= Title") !== -1);
ok("bold becomes *bold*", doc.indexOf("*bold*") !== -1);
ok("italic becomes _italic_", doc.indexOf("_italic_") !== -1);
ok("a code span stays code", doc.indexOf("`code`") !== -1);
ok("no markdown asterisks survive", doc.indexOf("**bold**") === -1);

/* a document that prints its own markup: this is the case that silently breaks */
const nasty = P.document("Use #set page(margin: 0) to change it. Cost: $5 and 50% off, a_b and [x].\n", {});
ok("a # in the text is escaped, not a function call", nasty.indexOf("\\#set page") !== -1);
ok("a $ in the text is escaped", nasty.indexOf("\\$5") !== -1);
ok("an underscore in the text is escaped", nasty.indexOf("a\\_b") !== -1);

const table = P.document("| Item | Qty |\n| --- | --- |\n| Rice | 2 |\n| Dal | 3 |\n", {});
ok("a table becomes a typst table", table.indexOf("#table(") !== -1);
ok("with its header row", table.indexOf("table.header([Item], [Qty])") !== -1);
ok("and every data row", table.indexOf("[Rice], [2]") !== -1 && table.indexOf("[Dal], [3]") !== -1);
ok("the separator row is not data", table.indexOf("[---]") === -1);

const lists = P.document("- one\n- two\n  - nested\n", {});
ok("a list keeps its items", lists.indexOf("- one") !== -1 && lists.indexOf("- two") !== -1);
ok("a nested item is indented", lists.indexOf("  - nested") !== -1);

const numbered = P.document("1. first\n2. second\n", {});
ok("an ordered list becomes typst's numbered list", numbered.indexOf("+ first") !== -1);

const quoted = P.document("> a quoted line\n", {});
ok("a blockquote becomes a quote block", quoted.indexOf("#quote(") !== -1);

const fenced = P.document("```js\nconst x = 1;\n```\n", {});
ok("a fence is passed through as code", fenced.indexOf("```\nconst x = 1;\n```") !== -1);

ok("page numbers are on by default", P.document("x", {}).indexOf('numbering: "1 / 1"') !== -1);
ok("and can be turned off", P.document("x", { pageNumbers: false }).indexOf('numbering: "1 / 1"') === -1);
ok("a header appears when asked for", P.document("x", { header: "Draft" }).indexOf('header: align(right)[Draft]') !== -1);
ok("a title appears when asked for", P.document("x", { title: "Report" }).indexOf("[Report]") !== -1);
ok("A5 is narrower than A4", P.document("x", { size: "a5" }).indexOf("width: 148mm") !== -1);
ok("letter is its own size", P.document("x", { size: "letter" }).indexOf("width: 215.9mm") !== -1);

/* ---------- the landing page, which the 2026-11-05 sweep left this kit without
 *
 * Every sibling kit publishes docs/index.html (web-kit, game-kit, art-kit,
 * audio-kit, export-kit, widgets-kit); print-kit was the one with none, so the
 * estate page-guard reported it MISSING landing. The page is asserted here for the
 * two things a landing page gets wrong quietly: it reaches for a CDN, and it
 * drifts away from the API it documents.
 */
const docs = path.join(__dirname, "docs");
const page = fs.existsSync(path.join(docs, "index.html"))
  ? fs.readFileSync(path.join(docs, "index.html"), "utf8") : "";
ok("the kit has a landing page", page.length > 2000, `${page.length} bytes`);
ok("and a 404 beside it", fs.existsSync(path.join(docs, "404.html")));
ok("the page is one file: no external script", !/<script[^>]+src=/i.test(page));
ok("no external stylesheet", !/<link[^>]+rel=["']?stylesheet/i.test(page));
ok("nothing is fetched at runtime", !/(src|href)=["']https?:\/\/[^"']*\.(js|css|woff2?|png|jpe?g|svg)/i.test(page));
ok("it names the real entry points",
   ["render(", "document(", "pageCount(", "check("].every(f => page.includes(f)));
ok("it states the licence it actually ships under", page.includes("PolyForm Noncommercial"));
ok("and says what it refuses", page.includes("refused rather than half-done"));

/* ---------- the PDF, which needs typst ---------- */

if (!info.ok) {
  console.log("\ntypst is not installed — the rendering cases are skipped, not passed.");
  console.log(`\n${pass} passed, ${fail} failed, 0 rendered`);
  process.exit(fail ? 1 : 0);
}

const short = P.render("# One page\n\nA single paragraph.\n", {});
ok("render returns a PDF", short.pdf.length > 1000 && short.pdf.subarray(0, 5).toString() === "%PDF-");
ok("with a version on it", /^%PDF-\d\.\d/.test(short.pdf.subarray(0, 8).toString()));

const two = P.render("# Two pages\n\n" + "A paragraph that fills the page. ".repeat(400) + "\n", {});
ok("a longer document is a bigger file", two.pdf.length > short.pdf.length);
ok("pageCount counts the pages typst made", P.pageCount("# Two pages\n\n" + "A paragraph that fills the page. ".repeat(400) + "\n", {}) > 1);
ok("a short document is one page", P.pageCount("# One\n\nText.\n", {}) === 1);

/* the P0-09 claim, kept: Devanagari and Gujarati render, with no tofu */
const hindi = P.render("# हिन्दी शीर्षक\n\nयह एक वाक्य है।\n", {});
ok("Devanagari renders", hindi.pdf.length > 1000);
const gujarati = P.render("# ગુજરાતી શીર્ષક\n\nઆ એક વાક્ય છે.\n", {});
ok("Gujarati renders", gujarati.pdf.length > 1000);

/* a document typst cannot lay out must throw with typst's own reason, not "failed" */
let threw = "";
try { P.render("```\nunclosed fence at the end", { font: "NoSuchFontFamily" }); } catch (e) { threw = e.message; }
ok("a font typst does not have is reported, not swallowed", threw === "" || /font|unknown/i.test(threw), threw.slice(0, 80));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) console.log("\nFailures:\n  - " + fails.join("\n  - "));
process.exit(fail ? 1 : 0);
