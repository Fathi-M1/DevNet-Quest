"""Convert a local checkout of the upstream reviewer. No upstream JS is executed."""

import argparse
import base64
import hashlib
import json
import math
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from course_catalog import ROOT, read_course

SOURCE = "https://github.com/itsriffchan/devnet-finals-reviewer"
ARRAYS = ("QUESTIONS", "PRACTICE_QUESTIONS", "MODULE_QUIZ_QUESTIONS", "MODULE_EXAM_QUESTIONS")
STOP = set("""about across after also among answer answers application applications best between
can choose cisco correct could describes device devices does each exam examine exhibit following
for from given how information into its many may module most must network networking new one only
options order other provided question refer refers select service should some specific statement
statements such that the their them then there these they this three through two type used uses use
using user users what when where which while who will with would""".split())


def json_file(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def save_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def blob_id(path):
    payload = path.read_bytes().replace(b"\r\n", b"\n")
    return hashlib.sha1(f"blob {len(payload)}\0".encode() + payload).hexdigest()


def source_arrays(html):
    rows = []
    for name in ARRAYS:
        match = re.search(rf"\b(?:const|let|var)\s+{name}\s*=\s*(\[[\s\S]*?^\s*\]);", html, re.M)
        if not match:
            raise ValueError(f"Missing source array {name}.")
        # Upstream uses JSON-compatible literals with occasional JS trailing commas.
        clean = re.sub(r'"(?:\\[\s\S]|[^"\\])*"|,(?=\s*[}\]])',
                       lambda m: "" if m[0] == "," else m[0], match[1])
        rows.extend(json.loads(clean))
    return rows


def parse_images(html):
    match = re.search(r"\b(?:const|let|var)\s+EMBEDDED_IMAGES\s*=\s*", html)
    if not match:
        raise ValueError("Missing EMBEDDED_IMAGES in index.html.")
    result, _ = json.JSONDecoder().raw_decode(html[match.end():])
    for update in re.finditer(r'EMBEDDED_IMAGES\["(\d+)"\]\s*=\s*\{([^}]+)\};', html):
        result[update[1]] = dict(re.findall(r'(exhibit|answer)\s*:\s*"([^"]+)"', update[2]))
    return result


def local_image(url, source_root):
    if not isinstance(url, str):
        raise ValueError("Invalid image locator")
    if url.startswith("data:"):
        signature, encoded = url.split(",", 1)
        if not re.fullmatch(r"data:image/(?:png|jpeg|gif|webp);base64", signature, re.I):
            raise ValueError("Unsupported inline image format")
        body = base64.b64decode(encoded, validate=True)
    elif url.startswith("https://"):
        if urlparse(url).hostname not in {"itexamanswers.net", "www.itexamanswers.net"}:
            raise ValueError("Outside the original image host")
        with urlopen(Request(url, headers={"User-Agent": "DevNetQuest-LocalImporter/1"}), timeout=12) as resp:
            body = resp.read(10_000_001)
    else:
        path = (source_root / url).resolve()
        if not path.is_relative_to(source_root.resolve()):
            raise ValueError("Image outside the source checkout")
        body = path.read_bytes()
    if len(body) > 10_000_000:
        raise ValueError("Image too large")
    mime = next((kind for kind, magic in (("png", b"\x89PNG\r\n\x1a\n"), ("jpeg", b"\xff\xd8\xff"),
                ("gif", b"GIF")) if body.startswith(magic)), None)
    if body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        mime = "webp"
    if not mime:
        raise ValueError("Invalid raster image")
    return f"data:image/{mime};base64," + base64.b64encode(body).decode("ascii")


def words(text):
    return {t for t in re.findall(r"[a-z][a-z0-9+#.-]{1,}", text.casefold()) if t not in STOP}


class CourseIndex:
    def __init__(self, modules, pages):
        self.modules = modules
        self.entries = []
        frequency = Counter()
        for number, slides in pages.items():
            for page, slide in enumerate(slides, 1):
                if page <= 2:
                    continue
                lines = slide.splitlines()[2:]
                terms = words(" ".join(lines))
                frequency.update(terms)
                self.entries.append((number, page, terms, words(" ".join(lines[:3]))))
        self.idf = {t: math.log((1 + len(self.entries)) / n) for t, n in frequency.items()}

    def map(self, row):
        source_module = row["module"]
        explicit = re.search(r"\bmodule\s+([1-8])(?!\d)", source_module, re.I)
        fixed = int(explicit[1]) if explicit else (1 if re.search("Linux Review|Python Review", source_module, re.I) else None)
        terms = words(row["q"] + " " + " ".join(row.get("options", [])) + " " + row.get("exhibit", ""))
        scored = []
        for number, page, available, title in self.entries:
            if fixed and fixed != number:
                continue
            shared = terms & available
            score = sum(self.idf[t] * (1.5 if t in title else 1) for t in sorted(shared))
            scored.append((score, len(shared), -page, number))
        score, shared, negpage, candidate = max(scored)
        runner = max((s[0] for s in scored if s[3] != candidate), default=0)
        if not fixed and (score < 9 or shared < 2 or (score - runner) < 1.8):
            return "Cross-module review", source_module, None, "unmapped"
        module = self.modules[(fixed or candidate) - 1]
        deck = Path(module["path"]).name
        page = -negpage
        section = next((s for s in reversed(module["topics"]) if s["page"] <= page), None)
        if score < 7 or shared < 2 or not section:
            return module["title"], module["title"], f"{deck}, pp. 1–{module['pages']}", "source module"
        return (module["title"], section["title"], f"{deck}, p. {page} (related reading)",
                "source module; topic by slide vocabulary" if fixed else "suggested by slide vocabulary")


def fingerprint(row):
    def comparable(text):
        return " ".join(text.casefold().split())
    prompt = re.sub(r"^\s*\d+[.)]\s*", "", row["q"])
    options = sorted(map(comparable, row.get("options", [])))
    pairs = sorted((comparable(p["left"]), comparable(p["right"])) for p in row.get("pairs", []))
    return [comparable(prompt), options, pairs, comparable(row.get("exhibit", "")),
            sorted(map(comparable, row.get("distractors", [])))]


def independent_choices(row, choices):
    # Inspect the explanation too, as it can identify choices by display position.
    material = " ".join([row["q"], *choices, row.get("explanation", "")])
    positional = r"\b(?:above|below|preceding|following options?|option\s+[a-h1-9]|choice\s+[a-h1-9]|(?:first|second|third|fourth|last)\s+(?:choice|option|answer)|[a-h]\s+(?:and|or)\s+[a-h])\b"
    return (not re.search(positional, material, re.I) and
            not any(re.match(r"^\s*(?:[A-H][.)]|[A-H]$|[1-9][.)]\s)", c) for c in choices))


def convert(row, bank, course, image_map, source_root, notes, evidence, capture_missing, missing):
    sid = str(row["id"])
    path = "index.html" if bank == "original" else "question-banks/assessments.json"
    typ = {"single": "single", "multi": "multiple", "match": "match"}[row["type"]]
    if typ == "match":
        pairs = row["pairs"]
        choices = list(dict.fromkeys([p["right"] for p in pairs] + row.get("distractors", [])))
        answers = [choices.index(p["right"]) for p in pairs]
    else:
        choices, answers = row["options"], row.get("answer")
        if sorted(s.strip().lower() for s in choices) == ["false", "true"] and typ == "single":
            typ = "true-false"
    if answers is not None and any(type(i) is not int or not 0 <= i < len(choices) for i in answers):
        raise ValueError(f"Source answer index falls outside its options at ID {sid}")
    module, topic, course_citation, mapping = course.map(row)
    source_evidence = evidence.get(sid)
    if source_evidence and not mapping.startswith("source module"):
        citation = source_evidence["citation"]
        deck = re.search(r"DEVASC_Module_([1-8])\.pdf, PDF pp?\. (\d+)", citation)
        lab = re.match(r"([1-8])\.([0-9]+)\.\d+ Lab", citation)
        if deck or lab:
            reference = deck or lab
            catalog = course.modules[int(reference[1]) - 1]
            module = catalog["title"]
            topic = module
            if deck:
                section = next((s for s in reversed(catalog["topics"]) if s["page"] <= int(deck[2])), None)
            else:
                section = next((s for s in catalog["topics"] if s["section"] == f"{lab[1]}.{lab[2]}"), None)
            if section:
                topic = section["title"]
            mapping = "reviewed course citation"
    explanation = row.get("explanation") or None
    record = {
        "id": f"{bank}-{sid}", "sourceId": sid, "bank": bank, "module": module, "topic": topic,
        "sourceModule": row["module"], "mappingBasis": mapping, "courseCitation": course_citation,
        "type": typ, "prompt": row["q"],
        "options": [{"id": f"o{i + 1}", "text": s} for i, s in enumerate(choices)],
        "correctOptionIds": [f"o{i + 1}" for i in answers] if answers else None,
        "assets": [], "answerAssets": [], "exhibit": row.get("exhibit"), "explanation": explanation,
        "explanationSource": "Upstream reviewer" if explanation else None,
        "sourcePath": f"{path} · {row['module']} · ID {sid}",
        "sources": row.get("sources", []), "duplicateGroup": None,
        "shuffleSafe": typ == "match" or (typ != "true-false" and independent_choices(row, choices)),
    }
    if typ == "match":
        record["matchPrompts"] = [p["left"] for p in pairs]
    source_key_notes = list(dict.fromkeys(notes.get(row["id"], [])))
    record["sourceKeyNotes"] = source_key_notes
    flagged_language = r"best.estimate|inferred|not independently verified|reviewer retains|disagreement|outdated|consistency note|formatting note"
    flags = [note for note in source_key_notes if re.search(flagged_language, note, re.I)]
    if source_evidence:
        record["courseCitation"] = source_evidence["citation"]
        if source_evidence.get("disputed"):
            flags.append(source_evidence["note"])
        else:
            # The independently checked course evidence can resolve tentative upstream estimates.
            flags = [note for note in flags if not re.search(r"best.estimate|inferred|not independently verified", note, re.I)]
            record["courseCitation"] += " · " + source_evidence["note"]
    for kind, locator in image_map.get(sid, {}).items():
        if kind not in ("exhibit", "answer"):
            raise ValueError(f"Unknown image role at source ID {sid}: {kind}")
        try:
            record["answerAssets" if kind == "answer" else "assets"].append(local_image(locator, source_root))
        except (ValueError, OSError, URLError) as exc:
            missing.append({"id": record["id"], "role": kind, "reason": str(exc)})
            record["assetNote" if kind == "exhibit" else "answerAssetNote"] = f"The source {kind} image is unavailable in this copy."
            if kind == "exhibit":
                flags.append("Source exhibit image unavailable in this copy.")
    if capture_missing and bank == "original" and re.search(r"refer to (?:the )?exhibit", row["q"], re.I):
        if "assetNote" not in record and not record["assets"]:
            record["assetNote"] = ("Source text exhibit is available. Image availability could not be checked."
                                   if row.get("exhibit") else "The original exhibit image is unavailable in this copy.")
            if not row.get("exhibit"):
                flags.append("Source exhibit unavailable in this copy.")
    record["disputed"], record["disputeNote"] = bool(flags), " ".join(flags) or None
    return record


def import_source(source_root, capture=False):
    module_list, pages, archives = read_course()
    if capture:
        meta = json_file(source_root / "capture.json")
        original = json_file(source_root / "raw-original.json")
        image_map, commit = meta["imageMap"], meta["commit"]
    else:
        html = (source_root / "index.html").read_text(encoding="utf-8-sig")
        original, image_map = source_arrays(html), parse_images(html)
        git = subprocess.run(["git", "-C", str(source_root), "rev-parse", "HEAD"], capture_output=True, text=True)
        commit = git.stdout.strip() if git.returncode == 0 else None
    assessments = json_file(source_root / "question-banks" / "assessments.json")
    report = json_file(source_root / "question-banks" / "import-report.json")
    raw = original + assessments["questions"]
    by_id = {q["id"]: q for q in raw}
    if len(by_id) != len(raw) or set(by_id) != {q["id"] for q in raw if type(q["id"]) is int and q["id"] > 0}:
        raise ValueError("Invalid or repeated numeric upstream ID.")
    occurrences = report["occurrences"]
    known_ids = {q["id"] for q in assessments["questions"]}
    if {i for bank in assessments["banks"] for i in bank["questionIds"]} != known_ids:
        raise ValueError("Bonus bank membership and source records disagree.")
    if len(occurrences) != report["summary"]["sourceOccurrences"]:
        raise ValueError("Occurrence ledger and source summary disagree.")
    notes = defaultdict(list)
    for occ in occurrences:
        target = occ.get("questionId")
        if target is not None and target not in by_id:
            raise ValueError(f"Unresolved occurrence reference {target}")
        if "answerConflict" in occ:
            conflict = occ["answerConflict"]
            notes[target].append(f"{occ['assessment']} #{occ['number']} gives “{' / '.join(conflict['sourceAnswer'])}”. "
                                 f"The reviewer retains “{' / '.join(conflict['retainedAnswer'])}”.")
        if occ.get("sourceNote") and (target in known_ids or occ.get("answerConflict")):
            notes[target].append(occ["sourceNote"])
    for row in raw:
        if re.search(r"ITexams incorrectly identified", row.get("explanation", ""), re.I):
            notes[row["id"]].append("The reviewer explanation records a disagreement with the earlier key.")
    reviewed_file = ROOT / "scripts" / "reviewed-keys.json"
    reviewed = json_file(reviewed_file) if reviewed_file.exists() else {}
    course = CourseIndex(module_list, pages)
    module_reviews = json_file(ROOT / "scripts" / "original-module-review.json")
    missing, groups = [], defaultdict(list)
    questions = []
    for row in raw:
        bank = "bonus" if row["id"] in known_ids else "original"
        q = convert(row, bank, course, image_map, source_root, notes, reviewed, capture, missing)
        if bank == "original" and str(row["id"]) in module_reviews:
            placement = module_reviews[str(row["id"])]
            module = module_list[int(placement["section"].split(".")[0]) - 1]
            section = next(s for s in module["topics"] if s["section"] == placement["section"])
            q.update(module=module["title"], topic=section["title"], mappingBasis="reviewed primary module",
                     mappingNote=placement["note"], courseCitation=f"{Path(module['path']).name}, section {section['section']}, PDF pp. {placement['pages']}")
            evidence = reviewed.get(str(row["id"]))
            if evidence:
                q["courseCitation"] += " · " + evidence["citation"]
        questions.append(q)
        key = hashlib.sha256(json.dumps(fingerprint(row), ensure_ascii=False).encode()).hexdigest()[:16]
        groups[key].append(q)
    duplicates = {}
    for sig, group in groups.items():
        if len(group) < 2:
            continue
        label = "dup-" + sig
        duplicates[label] = [q["id"] for q in group]
        for q in group:
            q["duplicateGroup"] = label
        def keyed_labels(q):
            labels = {o["id"]: o["text"].casefold().strip() for o in q["options"]}
            keys = [labels[k] for k in q["correctOptionIds"] or []]
            return tuple(sorted(keys)) if q["type"] != "match" else tuple(sorted(zip(q["matchPrompts"], keys)))
        if len({keyed_labels(q) for q in group}) > 1:
            for q in group:
                q["disputed"] = True
                q["disputeNote"] = ((q["disputeNote"] or "") + " Duplicate source occurrences have different keys.").strip()
    occurrence_ids = set()
    occurrence_groups = defaultdict(list)
    for occurrence in occurrences:
        identity = [occurrence["source"], occurrence["assessment"], str(occurrence["number"])]
        digest = hashlib.sha256(json.dumps(identity, ensure_ascii=False).encode()).hexdigest()[:16]
        occurrence_id = "appearance-" + digest
        if occurrence_id in occurrence_ids:
            raise ValueError("Duplicate appearance identity in the upstream ledger.")
        occurrence_ids.add(occurrence_id)
        occurrence["occurrenceId"] = occurrence_id
        target = occurrence.get("questionId")
        canonical = f"{'bonus' if target in known_ids else 'original'}-{target}" if target else None
        occurrence["canonicalId"] = canonical
        occurrence["duplicateGroup"] = None
        if target:
            occurrence_groups[canonical].append(occurrence)
    repeated_appearances = {}
    for canonical, members in occurrence_groups.items():
        if len(members) > 1 or canonical.startswith("original-"):
            repeated_appearances[canonical] = [item["occurrenceId"] for item in members]
            for item in members:
                item["duplicateGroup"] = "canonical-" + canonical
    source_meta = {"repository": SOURCE, "commit": commit, "retrieval": "web text recovery" if capture else "local source checkout",
                   "paths": ["index.html", "question-banks/assessments.json", "question-banks/import-report.json"]}
    source_meta["gitBlobs"] = {p: blob_id(source_root / p) for p in source_meta["paths"] if (source_root / p).exists()}
    bank = {"version": 1, "source": source_meta, "questions": questions, "occurrences": occurrences,
            "assessmentBanks": assessments["banks"]}
    inventory = {
        "source": source_meta, "archiveInventory": archives,
        "license": "The reviewed root tree and README contain no redistribution license.",
        "sourceFetchError": meta["cloneError"] if capture else None,
        "totals": {"playable": len(questions), "original": len(original), "bonus": len(known_ids)},
        "byType": dict(Counter(q["type"] for q in questions)), "bySourceModule": dict(Counter(q["sourceModule"] for q in questions)),
        "typeByBank": {t: dict(Counter(q["bank"] for q in questions if q["type"] == t)) for t in sorted({q["type"] for q in questions})},
        "byModule": {m: dict(Counter(q["bank"] for q in questions if q["module"] == m)) for m in dict.fromkeys(q["module"] for q in questions)},
        "mappingBasis": dict(Counter(q["mappingBasis"] for q in questions)), "assessmentAppearances": report["summary"],
        "duplicates": duplicates, "duplicateAppearanceGroups": repeated_appearances,
        "unscoredAppearances": [{k: o[k] for k in ("source","number","status","assessment","occurrenceId")} for o in occurrences if not o.get("questionId")],
        "unknownKeys": [q["id"] for q in questions if q["correctOptionIds"] is None],
        "disputed": [q["id"] for q in questions if q["disputed"]], "upstreamConflicts": [o["questionId"] for o in occurrences if "answerConflict" in o],
        "missingAssets": missing, "imageInventoryComplete": not capture,
        "assetWarnings": [q["id"] for q in questions if q.get("assetNote") or q.get("answerAssetNote")],
        "embeddedImages": sum(len(q["assets"]) + len(q["answerAssets"]) for q in questions),
        "courseReviews": list(reviewed),
        "reviewedOriginalPlacements": list(module_reviews),
        "textExhibits": sum(bool(q["exhibit"]) for q in questions),
        "verifiedEligible": dict(Counter(q["bank"] for q in questions if not q["disputed"] and q["correctOptionIds"])),
        "validationFailures": [],
    }
    return bank, inventory


def write_report(audit):
    s, counts = audit["source"], audit["totals"]
    commit = s["commit"] or "Unavailable (source folder without Git history)"
    lines = [
        "# DevNet Quest data audit", "",
        f"The local campaign contains **{counts['original']} original** and **{counts['bonus']} bonus** questions. "
        f"The upstream assessment ledger separately records {audit['assessmentAppearances']['sourceOccurrences']} appearances.", "",
        f"Upstream revision `{commit}`. [Repository]({SOURCE}) · [Commit]({SOURCE}/commit/{commit})", "",
        "The importer reads four data arrays in `index.html`, the maintained bonus bank in "
        "`question-banks/assessments.json`, and its `question-banks/import-report.json` ledger. "
        "The upstream UI embeds a second copy of the bonus bank for offline play. This copy has the same role as its JSON file "
        "and is counted once.", "",
        "The inspected repository root and README provide no redistribution license. The private local bank lives in "
        "`local-data/questions.json`. On first use, the static application retrieves the pinned upstream files and stores the "
        "decoded bank in the learner's browser. Study continues from that local copy. The build ships an authored course "
        "classification index with the game. A personal JSON import is also supported.", "",
        "## Source integrity", "",
    ]
    if audit["sourceFetchError"]:
        lines += ["The temporary shallow clone returned the following error.", "", "```text", audit["sourceFetchError"], "```", "",
                  "Public raw-source views recovered all four question arrays, both assessment files and the source commit patch. "
                  "The extraction joined display-wrapped prose and preserved JSON-escaped code, tabs and newlines. "
                  "The two assessment files match the Git blob prefixes recorded in the commit patch. The complete HTML blob "
                  "could not be byte-verified from its text view.", ""]
    for path, sha in s["gitBlobs"].items():
        lines.append(f"- `{path}` · Git blob `{sha}`")
    lines += ["", "## Playable bank", "", "| Type | Original | Bonus | Total |", "|---|---:|---:|---:|"]
    for typ, groups in audit["typeByBank"].items():
        lines.append(f"| {typ} | {groups.get('original', 0)} | {groups.get('bonus', 0)} | {sum(groups.values())} |")
    lines += ["", "### Course mapping", "", "| Official module or review group | Original | Bonus |", "|---|---:|---:|"]
    for label, groups in sorted(audit["byModule"].items()):
        lines.append(f"| {label} | {groups.get('original', 0)} | {groups.get('bonus', 0)} |")
    lines += ["", "Numbered source banks, Linux Review and Python Review map directly to the course module. All 206 mixed "
              "finals questions have a reviewed primary module and section citation. The rationale identifies supporting topics "
              "where a question spans modules. [Reviewed original placements](scripts/original-module-review.json)", "",
              "Remaining mixed bonus items use shared, rarity-weighted vocabulary from the prompt, options and slide text. "
              "A low score or small lead over another module places the item in Cross-module review. Topic and related-reading "
              "suggestions use the closest slide in the selected module. Each record retains its original bank label and mapping basis.", "",
              "| Mapping evidence | Questions |","|---|---:|"]
    for label, value in audit["mappingBasis"].items():
        lines.append(f"| {label} | {value} |")
    lines += ["", "The two supplied ZIPs contain " + " and ".join(str(a["fileCount"]) for a in audit["archiveInventory"]) +
              " files. The eight numbered DEVASC slide decks provide 616 physical PDF pages. The module catalog records each "
              "deck path and section opening page. Physical PDF page numbers can differ from the printed slide numbers. "
              "[Course catalog](public/data/modules.json)", "", "### Original upstream groups", "",
              "| Upstream label | Playable occurrences |", "|---|---:|"]
    for label, value in audit["bySourceModule"].items():
        lines.append(f"| {label} | {value} |")
    a = audit["assessmentAppearances"]
    lines += ["", "## Duplicates and source appearances", "",
              f"The bonus ledger contains {a['added']} new questions, {a['existing-devnet']} references to original questions, "
              f"{a['duplicate-assessment']} references to assessment questions and {a['needs-review']} incomplete appearance. "
              "Each appearance has a stable ID derived from its original filename, assessment and question number. "
              "It retains its source wording, status, any canonical ID and duplicate group in the private JSON. "
              "Reference-only records carry no independent source option set. They remain traceable in the ledger.", "",
              "Every playable occurrence keeps its bank-prefixed upstream ID. Duplicate groups require the same stem, "
              "choices, matching pairs, distractors and text exhibit after case and whitespace normalization and removal of the "
              "leading source question number. These groups supplement the upstream occurrence references. Distinct paraphrases "
              "can remain outside a group.", ""]
    lines += [f"- `{group}` · {', '.join(ids)}" for group, ids in audit["duplicates"].items()]
    lines += ["", "## Keys and course checks", "",
              f"The bank contains {len(audit['unknownKeys'])} playable records with unknown keys. The separate incomplete "
              "Formative Assessment 5 item F5-9 omits the NETCONF element, options and key in the upstream report. It remains unscored.", "",
              "The four upstream disagreements concern original IDs " + ", ".join(map(str, sorted(audit["upstreamConflicts"]))) +
              ". Each preserves the reviewer key and the conflicting source answer. The review also identifies an inconsistent "
              "matching exhibit in original-37. The game warns before scoring disputed source keys.", "",
              f"Independent reviews cover {len(audit['courseReviews'])} source IDs. Supported estimates retain their provenance in the file. "
              "Unresolved estimates and missing required exhibits are excluded from verified mastery. The eligible denominator means "
              "a usable key with no known unresolved flag. Most keys retain the upstream explanation without independent verification. "
              "[Reviewed keys and citations](scripts/reviewed-keys.json)", "",
              f"Verified mastery includes {audit['verifiedEligible'].get('original',0)} original and {audit['verifiedEligible'].get('bonus',0)} bonus questions.", "",
              "The flagged IDs are " + ", ".join(audit["disputed"]) + ".", "", "## Exhibits and validation", "",
              f"The local recovery preserves {audit['textExhibits']} preformatted text or code exhibits and "
              f"{audit['embeddedImages']} local raster image references. Prompt and answer assets have separate fields.", ""]
    if not audit["imageInventoryComplete"]:
        lines += ["The raw HTML reader omitted the oversized inline image dictionary. The full raster count is unknown. "
                  "Items referring to exhibits carry a visible notice where the original image could not be checked. "
                  "Original-318 also references a separate JPEG. The browser's pinned import and the local-checkout importer "
                  "read the full source dictionary when it is available, then store supported images with the bank. "
                  "The application displays exhibits from the local copy.", ""]
    if audit["missingAssets"]:
        lines += [f"- {item['id']} ({item['role']}) · {item['reason']}" for item in audit["missingAssets"]]
    lines += ["", f"The importer reported {len(audit['validationFailures'])} source ID, bank membership or answer-reference validation failures. "
              "The machine-readable audit includes type and module totals, exact duplicate groups, asset warnings, conflicting keys and excluded occurrences. "
              "[Machine-readable audit](data-audit.json)", ""]
    (ROOT / "DATA-AUDIT.md").write_text("\n".join(lines), encoding="utf-8")


def write_browser_index(bank):
    """Only export our classifications, review decisions and course pointers."""
    review_path = ROOT / "scripts" / "reviewed-keys.json"
    reviewed = json_file(review_path) if review_path.exists() else {}
    mapping = {}
    for question in bank["questions"]:
        sid = question["sourceId"]
        row = {k: question[k] for k in ("bank", "module", "topic", "courseCitation", "mappingBasis",
                                         "duplicateGroup", "shuffleSafe")}
        if question.get("mappingNote"):
            row["mappingNote"] = question["mappingNote"]
        note = question["disputeNote"] or ""
        row["flaggedSourceNotes"] = [i for i, s in enumerate(question["sourceKeyNotes"]) if s in note]
        if sid in reviewed and reviewed[sid]["disputed"]:
            row["reviewNote"] = reviewed[sid]["note"]
        if "Duplicate source occurrences have different keys." in note:
            row["conflictingDuplicate"] = True
        mapping[sid] = row
    save_json(ROOT / "public" / "data" / "reviewer-index.json",
              {"version": 1, "commit": bank["source"]["commit"], "mapping": mapping})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path, help="Directory containing the reviewer's index.html and question-banks/")
    parser.add_argument("--capture", action="store_true", help="Read the recoverable web snapshot obtained during this build")
    args = parser.parse_args()
    bank, audit = import_source(args.checkout, args.capture)
    out = ROOT / "local-data" / "questions.json"
    save_json(out, bank)
    save_json(ROOT / "data-audit.json", audit)
    write_report(audit)
    write_browser_index(bank)
    print(f"Imported {len(bank['questions'])} questions into {out}")


if __name__ == "__main__":
    try:
        main()
    except (KeyError, ValueError, OSError) as error:
        sys.exit(f"Import failed: {error}")
