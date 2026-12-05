# S1000D reference PDFs against the platform: what is not implemented, and whether the manual structure and style follow the PDFs

Written 2026-12-05 from the five PDFs in `manual format/S1000d/` and a scan of the code. Method and limits are at the end.

## 1. What each PDF is (and what it can be compared with)

| PDF | What it is | Use for the comparison |
|---|---|---|
| `S1000D_Issue_4.2.pdf` (3,547 pp.) | The specification | The authority for structure (Chap 5.3), page layout and typography (Chap 6.2) and the feature list |
| `S1000D_Issue_5.0 dated Jun 2019.pdf` (68 pp.) | One chapter only: 8.2.5 Maintained SNS, air vehicle | SNS content (the platform ships the 4.2 maintained SNS tables as presets; this is the 5.0 version of one of them) |
| `Getting acquainted with S1000D.pdf` (134 pp.) | A 2013 tutorial deck | Concepts: data module, CSDB, information sets, applicability, externalization, page-oriented and IETP output, filtering, data exchange, BREX |
| `S1000D Issue 4.2 Pocket Guide.pdf` (64 pp.) | A short reference | Codes and naming |
| `navsea s1000d taag.pdf` (142 pp.) | NAVSEA tagging and authoring guidelines for **Issue 4.0.1** (MIL-DTL-24784C) | A customer rule set (which elements to use and how). It does **not** define page styling |

## 2. Manual structure and style: does the output follow the PDFs?

The specification defines page layout and typography in **Chap 6.2** (not in the other PDFs). The platform's S1000D output (the reference "Xignal" house template, the default for S1000D projects) follows it closely. Compared with 6.2.1 and 6.2.2:

| Rule in the specification | Platform | State |
|---|---|---|
| Sans-serif type | Arial / Liberation Sans | Follows |
| Body text 10 pt, ragged right recommended | 10 pt, left aligned | Follows |
| Publication module code top outside corner of the header, 11 pt bold | Yes, mirrored on left and right pages | Follows |
| Data module code, issue date and "Page n" in the footer, 11 pt bold | Yes | Follows |
| Applicability block "Applicable to:" in the footer | Yes ("All" when none) | Follows |
| Security marking in header and footer, centred | Yes (from the module class or the project's marking) | Follows |
| In-work mark "This is a draft copy of Issue 002-01. Printed ..." 8 pt in the inner margin | Yes | Follows |
| Logotype top outside corner of the header | Yes | Follows |
| "End of data module" on the last page of each module | Yes (static phrase) | Follows in part: see 3.2 |
| Centerhead 14 pt bold | 14 pt | Follows (other heading levels not measured) |
| Mirrored headers and footers (BRDP-S1-00474) | Yes | Follows |
| Contents list, list of illustrations, list of abbreviations, list of effective data modules (LOEDM), highlights | Generated or rendered from front matter modules | Follows (see 3.2 for the rest of the front matter list) |
| Page sizes A4 and A3 landscape foldouts | A4, and A3 landscape for foldouts | Follows |

So for page furniture and text typography the answer is **yes, it follows the specification** (it was built from the reference publication, which is itself built on Chap 6.2). Two caveats: the exact margins and the 1 pt header/footer rule are drawn in figures of the PDF that I did not measure, and the heading sizes below Centerhead were not compared.

What does **not** follow, or is not offered, is listed next.

## 3. Features and rules not implemented

### 3.1 Page-oriented output (Chap 6.2)

| Spec | Gap |
|---|---|
| 2.1 page sizes | Only A4 and A3. No A5, ANSI A / B, or 5 x 8 in index card (`paper.size` accepts A4 or A3 only) |
| 2.5 double column text | Not supported (every page master has one column) |
| 2.4.3 safety classification | The word "Alert" is not printed in the header for `productSafety safetyLabel="alert"` |
| 2.4.2 | Commercial classification and national caveat as the page marking (BRDP-S1-00486) are not offered; derivative classification is kept in the data but not printed on the title page |
| 2.3 "Produced by - Printed in" | Producer is printed; the "Printed in <country>" part is not |
| 2.4.5 | "End of" followed by the data module title (the dynamic form, BRDP-S1-00490) is not selectable; the phrase is fixed by a stylesheet parameter with no screen |
| 2.4.1.4 | Foldouts: no choice between interspersed and at the end, no double page numbering (11/12), last page without header and footer not checked |
| 6.2.3.x | Dedicated layouts for fault isolation (6.2.3.4), component maintenance (6.2.3.6) and service bulletin (6.2.3.7) pages: those types print with generic formatting |

### 3.2 Front matter (Chap 5.3.1.1, 19 items)
Generated or rendered: title page, contents, list of illustrations, list of abbreviations, LOEDM, highlights.
No handler found for: list of effective pages (00R), change record (00T), list of terms (006), list of symbols (007), technical standard record (008), list of applicable specifications (00V), lists of support equipment, supplies and spares (00B, 00C, 00D), and printed ACT, CCT and PCT (00W, 00Q, 00P). An author can write them as data modules, but they get no special layout.

### 3.3 Data module types that print generically
The 21 types validate, build and print every word (verified by the existing per-type tests), but only descriptive, procedural, fault (partly), crew (partly), IPD, front matter and the safety constructs have layout rules. **Checklist, maintenance schedule, wiring data and wiring fields, process, learning, service bulletin and the common information repository print as plain element-by-element text**, not the tables and forms the specification describes (Chap 3.9.5.2.5, 3.9.5.2.9, 3.9.5.2.13 to 3.9.5.2.15).

### 3.4 Not built at all
* **IETP output** (Chap 6.3, 6.4, 7.4.1): no interactive publication; the HTML output is a static page set. No playback of audio, video or 3D.
* **Process data module logic engine** (3.9.5.2.10, 7.6): the type can be authored and validated; nothing runs it.
* **Subject index** (9.2.3 and `indexFlag`): flags are kept, but no index is generated.
* **SCORM**: content packages can be imported, edited and exported but not built from modules (4.15.3), and not schema-checked (the IEEE LOM schema is not available).
* **Zoning and access** (3.4) and the **alternates concept** (4.13.3): no support beyond the common information repository data module type.
* **Dublin Core / RDF / LOM metadata** generation (7.5.3, 7.5.4): schemas are bundled; no metadata is produced.
* **Issue 7.0**: no DDN, comment, update or SCORM schema.

### 3.5 Removed or decided by the owner (not gaps)
Applicability screens, the CSDB/Files page, System 2 SNS, Brand pack and the Codes strip were removed on purpose.

## 4. The NAVSEA document
It is a rule set for Issue 4.0.1 (the wizard offers 4.2, 5.0, 6.0 and 7.0). It tells authors which elements to tag and how, per schema. The platform's BREX engine could enforce such rules, but no NAVSEA BREX exists in the project. If Navy projects are a target, the next step is to turn Appendix B into a project BREX and decide whether Issue 4.0.1 must be offered.

## 5. Suggested order of work
1. Page-oriented gaps that are small and visible: "Alert" marking, caveat and commercial marking, "End of <title>" option, "Printed in", paper sizes A5 and ANSI A (settings plus page masters).
2. The missing front matter pages (list of effective pages, change record, list of terms, symbols, standards, support equipment, supplies, spares) and printed ACT, CCT and PCT.
3. Layouts for checklist, maintenance schedule, service bulletin and fault pages (6.2.3.x).
4. Subject index.
5. Double column text, wiring data, process and learning output, IETP: large, and only if a customer asks.

## Method and limits
* I did not read all 3,547 pages of the specification. I read its chapter list, Chap 5.3.1.1 (front matter) and Chap 6.2.1 and 6.2.2 (layout and typography) in full where they set the rules, and used the other PDFs for concepts and the customer rule set.
* Code findings come from searching the stylesheets, the house template and the screens for each rule or element. "No handler found" means no template or setting mentions it; a stylesheet could still print it through a generic rule. The per-type PDF tests prove the text appears, not that the layout matches the specification.
* Nothing was rendered side by side with the figures of Chap 6.2, so measurements (margins, rule weights, heading sizes below Centerhead) are not confirmed.
