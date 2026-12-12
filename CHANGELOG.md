# Changelog

## 1.0.0 — 2026-12-12

### Added
- `Print.render(markdown, opts)` — markdown to PDF bytes through typst, with the `.typ`
  source written to a temp dir and kept on failure so the compiler's complaint has a file
  next to it.
- `Print.document()` (the `.typ` alone), `Print.pageCount()` (typst renders one PNG per
  page, so counting the files cannot disagree with the document), `Print.check()`.
- Page setup: A4/A5/A6/B5/Letter/Legal, margins, body size, title, running head, page
  numbers, heading numbering, language for hyphenation.
- A CLI: `node print-kit.js in.md -o out.pdf`, `--check`, `--typst`.

### Verified
- 32 assertions: 24 on the generated source with no binary needed (markup escaped rather
  than executed, tables keeping their rows, nested lists indented, page setup honoured),
  8 rendering real PDFs (page counts, Devanagari, Gujarati).
- Two defects the suite caught while the kit was being written: `**bold**` reached the
  page as literal `__bold__` because the line was escaped *before* the emphasis was
  parsed; and a nested list item printed at the top level because typst nests by
  indentation and the source had none.

PolyForm Noncommercial 1.0.0. (c) 2026 Dr Sohil Momin.
