# DevNet Quest data audit

The local campaign contains **421 original** and **157 bonus** questions. The upstream assessment ledger separately records 392 appearances.

Upstream revision `254d3202eff7bb7cf8b4ba0fba59ace304d9cee5`. [Repository](https://github.com/itsriffchan/devnet-finals-reviewer) · [Commit](https://github.com/itsriffchan/devnet-finals-reviewer/commit/254d3202eff7bb7cf8b4ba0fba59ace304d9cee5)

The importer reads four data arrays in `index.html`, the maintained bonus bank in `question-banks/assessments.json`, and its `question-banks/import-report.json` ledger. The upstream UI embeds a second copy of the bonus bank for offline play. This copy has the same role as its JSON file and is counted once.

The inspected repository root and README provide no redistribution license. The private local bank lives in `local-data/questions.json`. On first use, the static application retrieves the pinned upstream files and stores the decoded bank in the learner's browser. Study continues from that local copy. The build ships an authored course classification index with the game. A personal JSON import is also supported.

## Source integrity

The temporary shallow clone returned the following error.

```text
fatal: unable to access 'https://github.com/itsriffchan/devnet-finals-reviewer/': Failed to connect to github.com:443 after 89 ms: Could not connect to server
```

Public raw-source views recovered all four question arrays, both assessment files and the source commit patch. The extraction joined display-wrapped prose and preserved JSON-escaped code, tabs and newlines. The two assessment files match the Git blob prefixes recorded in the commit patch. The complete HTML blob could not be byte-verified from its text view.

- `question-banks/assessments.json` · Git blob `32a5574ca5e6b2169fdb2f9fbfaef9f52e757927`
- `question-banks/import-report.json` · Git blob `3d34f9912f2fdde4e480651979b30d835f3185ca`

## Playable bank

| Type | Original | Bonus | Total |
|---|---:|---:|---:|
| match | 38 | 0 | 38 |
| multiple | 75 | 0 | 75 |
| single | 308 | 157 | 465 |

### Course mapping

| Official module or review group | Original | Bonus |
|---|---:|---:|
| Application Deployment and Security | 59 | 20 |
| Cisco Platforms and Development | 60 | 44 |
| Course Introduction | 29 | 9 |
| Cross-module review | 0 | 18 |
| Infrastructure and Automation | 52 | 4 |
| Network Fundamentals | 74 | 4 |
| Software Development and Design | 56 | 17 |
| The DevNet Developer Environment | 34 | 11 |
| Understanding and Using APIs | 57 | 30 |

Numbered source banks, Linux Review and Python Review map directly to the course module. All 206 mixed finals questions have a reviewed primary module and section citation. The rationale identifies supporting topics where a question spans modules. [Reviewed original placements](scripts/original-module-review.json)

Remaining mixed bonus items use shared, rarity-weighted vocabulary from the prompt, options and slide text. A low score or small lead over another module places the item in Cross-module review. Topic and related-reading suggestions use the closest slide in the selected module. Each record retains its original bank label and mapping basis.

| Mapping evidence | Questions |
|---|---:|
| reviewed primary module | 206 |
| source module; topic by slide vocabulary | 208 |
| source module | 7 |
| suggested by slide vocabulary | 123 |
| unmapped | 18 |
| reviewed course citation | 16 |

The two supplied ZIPs contain 91 and 35 files. The eight numbered DEVASC slide decks provide 616 physical PDF pages. The module catalog records each deck path and section opening page. Physical PDF page numbers can differ from the printed slide numbers. [Course catalog](public/data/modules.json)

### Original upstream groups

| Upstream label | Playable occurrences |
|---|---:|
| Course Final | 107 |
| Module 1 | 18 |
| Module 2 | 12 |
| Module 3 | 16 |
| Module 4 | 16 |
| Module 5 | 19 |
| Module 6 | 15 |
| Module 7 | 16 |
| Module 8 | 15 |
| Practice Final | 99 |
| DevNet Associate 1.2.3 Quiz - Linux Review (Answers) | 5 |
| DevNet Associate 1.3.4 Quiz - Python Review (Answers) | 5 |
| 2.3.2 Module 2_ The DevNet Developer Environment Quiz (Answers) | 10 |
| 3.7.2 Module 3_ Software Development and Design Quiz (Answers) | 10 |
| 4.9.3 Module 4_ Understanding and Using APIs Quiz (Answers) | 12 |
| 5.7.2 Module 5_ Network Fundamentals Quiz (Answers) | 12 |
| 6.6.2 Module 6_ Application Deployment and Security Quiz | 13 |
| 7.8.2 Module 7_ Introduction to Automating, Developing, and Deploying Applications with Cisco Quiz (Answers) | 11 |
| 8.8.4 Module 8_ Cisco Platforms and Development Quiz (Answers) | 10 |
| Summative Assessment 2 | 38 |
| Formative Assessment 5 | 12 |
| Summative Assessment 3 | 44 |
| Midterm Assessment | 42 |
| Summative Assessment 4 | 21 |

## Duplicates and source appearances

The bonus ledger contains 157 new questions, 165 references to original questions, 69 references to assessment questions and 1 incomplete appearance. Each appearance has a stable ID derived from its original filename, assessment and question number. It retains its source wording, status, any canonical ID and duplicate group in the private JSON. Reference-only records carry no independent source option set. They remain traceable in the ledger.

Every playable occurrence keeps its bank-prefixed upstream ID. Duplicate groups require the same stem, choices, matching pairs, distractors and text exhibit after case and whitespace normalization and removal of the leading source question number. These groups supplement the upstream occurrence references. Distinct paraphrases can remain outside a group.

- `dup-b8f66f3ea26b4bf6` · original-5, original-365
- `dup-e225d47510c7f9c4` · original-14, original-107
- `dup-afe21e10dbcecdfa` · original-18, original-313
- `dup-3a534946fa5976ac` · original-23, original-420
- `dup-b725c03807927434` · original-26, original-418
- `dup-314cde3739d3be33` · original-27, original-279
- `dup-63b08750c2657244` · original-28, original-417
- `dup-55c58f651c67473a` · original-78, original-369
- `dup-a04c0f1a07c8cb48` · original-97, original-398
- `dup-7c6a82206b360759` · original-142, original-278
- `dup-7c07d5c2bca35214` · original-284, original-377
- `dup-a2741cef06e9fe98` · original-288, original-302

## Keys and course checks

The bank contains 0 playable records with unknown keys. The separate incomplete Formative Assessment 5 item F5-9 omits the NETCONF element, options and key in the upstream report. It remains unscored.

The four upstream disagreements concern original IDs 124, 160, 336, 352. Each preserves the reviewer key and the conflicting source answer. The review also identifies an inconsistent matching exhibit in original-37. The game warns before scoring disputed source keys.

Independent reviews cover 30 source IDs. Supported estimates retain their provenance in the file. Unresolved estimates and missing required exhibits are excluded from verified mastery. The eligible denominator means a usable key with no known unresolved flag. Most keys retain the upstream explanation without independent verification. [Reviewed keys and citations](scripts/reviewed-keys.json)

Verified mastery includes 406 original and 146 bonus questions.

The flagged IDs are original-26, original-37, original-83, original-124, original-160, original-262, original-288, original-302, original-318, original-336, original-352, original-353, original-359, original-385, original-418, bonus-438, bonus-440, bonus-442, bonus-446, bonus-448, bonus-451, bonus-511, bonus-533, bonus-534, bonus-543, bonus-549.

## Exhibits and validation

The local recovery preserves 57 preformatted text or code exhibits and 0 local raster image references. Prompt and answer assets have separate fields.

The raw HTML reader omitted the oversized inline image dictionary. The full raster count is unknown. Items referring to exhibits carry a visible notice where the original image could not be checked. Original-318 also references a separate JPEG. The browser's pinned import and the local-checkout importer read the full source dictionary when it is available, then store supported images with the bank. The application displays exhibits from the local copy.

- original-318 (exhibit) · <urlopen error [WinError 10013] An attempt was made to access a socket in a way forbidden by its access permissions>

The importer reported 0 source ID, bank membership or answer-reference validation failures. The machine-readable audit includes type and module totals, exact duplicate groups, asset warnings, conflicting keys and excluded occurrences. [Machine-readable audit](data-audit.json)
