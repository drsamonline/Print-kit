# Changelog

## Unreleased — 2026-12-13

### Changed
- **The "Consumers" claim in the README was wrong for all three consumers** and is now
  replaced with what each one actually needed. None of them could take `Print.render` "in
  place of its own HTML-print path": abhilekh's print path is the product (letterhead,
  watermark, seal, bilingual stacking), HMS already has a byte-deterministic ReportLab
  engine, and book-kit has no print path at all. In all three the work was a serialiser from
  that consumer's own model to markdown — one per consumer.

### Adopted
| Consumer | Commit | Evidence |
|---|---|---|
| abhilekh | `cb8c688` | `tools/blocks-to-markdown.mjs`, `tools/print-pdf.mjs`; 246 templates across 6 packs serialise with 0 blocks lost; `nabh-6 --all` → 50 PDFs, 1 page each, 22–29 KB |
| HMS | `ebc8732` | `report_md.py`, `scripts/print_envelope.py`; the same Hindi invoice that ReportLab renders as `IIII III` renders here as `सोहिल मोमिन` |
| book-kit | `a30a8e9` | `Book.markdown`, `tools/print-book.mjs`; a real A5 twice, byte-identical |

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
