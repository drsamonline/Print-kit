# print-kit

<!-- visual:start -->
<p align="center">
  <img src="assets/readme/card.svg" alt="Print-kit: Offline-first, open source - no account, no telemetry." width="100%">
</p>
<!-- visual:end -->

**Markdown to a print-ready PDF, through typst.** Zero npm dependencies. One file, one
binary.

A browser prints a *web page*: margins are whatever the page's CSS says, page breaks
land where the layout happens to overflow, and the same document prints differently on
two machines. typst lays out a *document* — A4 or A5 or Letter, a gutter, running heads,
page numbers, hyphenation — and the same input gives the same bytes every time.

```js
const Print = require("./print-kit.js");

const { pdf } = Print.render("# Report\n\nSome **bold** text.\n", {
  size: "a5", margin: "18mm", title: "Quarterly", header: "Draft",
});
require("fs").writeFileSync("report.pdf", pdf);

Print.document(md, opts);     // the .typ source, when a repo keeps the intermediate
Print.pageCount(md, opts);    // how many pages it comes to
Print.check();                // { ok, bin, version }
```

```sh
node print-kit.js report.md -o report.pdf --size a5 --title "Quarterly" --header Draft
node print-kit.js --check
node print-kit.js --typst report.md          # print the .typ instead of compiling
```

## What it converts

Headings (numbered), paragraphs, **bold**, *italic*, `code` spans, fenced code, nested
lists (ordered and unordered), blockquotes, tables with a header row, horizontal rules,
and links (printed as `label (url)`).

Everything else is printed as text, escaped — a document that contains `#set page(...)`
prints those characters, it does not run them. That is the failure a markdown-to-PDF
converter is most likely to have and least likely to notice, so it is a test.

Not supported, and refused rather than half-done: images (nothing is fetched), footnotes,
reference-style links, HTML passthrough.

## Page setup

| Option | Default | |
|---|---|---|
| `size` | `a4` | `a4`, `a5`, `a6`, `b5`, `letter`, `legal` |
| `margin` | `20mm` | any CSS-ish length; the number is read in mm |
| `font` | `Libertinus Serif` | falls back to DejaVu Serif |
| `size_pt` | `11` | body size |
| `title` | — | centred above the body |
| `header` | — | right-aligned running head |
| `pageNumbers` | `true` | `1 / 1` at the foot |
| `numbering` | `1.1` | heading numbering pattern |
| `lang` | — | BCP-47 tag, for hyphenation |

## The binary

typst is one static executable (~30 MB). Put it in `bin/typst` beside the kit, or on
`PATH`, or set `PRINT_KIT_TYPST=/path/to/typst`. `node print-kit.js --check` says which
one it found, and every entry point fails with a sentence rather than a stack trace when
there is none.

## Verified

```
node test-node.js
24 passed, 0 failed without a typst binary (the 8 PDF cases skip); 32 passed with one
```

24 of those need no binary (the `.typ` it writes: escaping, headings, tables, lists,
page setup); 8 render real PDFs — page counts from typst's own output, and Devanagari and
Gujarati, which is the claim P0-09 measured. Without typst installed the rendering cases
are **skipped and reported**, never counted as passed.

## Consumers — adopted 2026-12-13, and not the way this file first said

This section used to claim that each consumer needs `Print.render(markdown, opts)` "in place
of its own HTML-print path, and nothing else". All three consumers were read before any code
was written, and **the claim was wrong in every one of them**:

| Consumer | What its print path actually is | What the adoption turned out to be |
|---|---|---|
| `abhilekh` | `window.print()` over hand-built `.page` divs: letterhead, controlled-copy watermark, seal block, English stacked over Hindi, and `print-css.js` so `print-all.html` keeps its styles on `file://` | **Not a swap.** A markdown dialect cannot carry any of that. `tools/blocks-to-markdown.mjs` + `tools/print-pdf.mjs` add the second output: the same pack as a byte-identical PDF, no browser. 246 templates, 0 blocks lost |
| `HMS` | A server-side, byte-deterministic ReportLab engine over 16 print-envelope types | **Not a swap** — a swap would be a regression. But that engine draws in Helvetica with no font registered, so an Indian script prints as `IIII`. `report_md.py` + `scripts/print_envelope.py` are the path that prints the script |
| `book-kit` | **None.** It is a data library; the companion apps own their printing | `Book.markdown(book, opts)` — the missing step between the model and any PDF — plus `tools/print-book.mjs` |

The general lesson, since three of three were wrong: **a kit that takes markdown is not
adopted by a caller that holds structured data.** The caller needs a serialiser first, and
that serialiser is the work — one per consumer, not one call.

## Licence

PolyForm Noncommercial 1.0.0. (c) 2026 Dr Sohil Momin.