"""Read the supplied course archives without extracting or republishing slides."""

import json
import re
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "public" / "data" / "modules.json"


def read_course():
    import fitz  # PyMuPDF; used only during local ingestion

    modules, pages, archives = [], {}, []
    for archive in sorted((ROOT / "sources").glob("CS0016_DevNet_Part*.zip")):
        with ZipFile(archive) as files:
            archives.append({"name": archive.name, "fileCount": len(files.infolist())})
            for item in files.namelist():
                match = re.search(r"/(DEVASC_Module_(\d+)\.pdf)$", item)
                if not match:
                    continue
                number = int(match[2])
                with fitz.open(stream=files.read(item), filetype="pdf") as pdf:
                    content = [p.get_text() for p in pdf]
                title = " ".join(content[0].split(":", 1)[1].split("DevNet Associate")[0].split())
                sections = []
                for page, body in enumerate(content, start=1):
                    heading = " ".join(" ".join(body.splitlines()[2:]).split())
                    heading_match = re.fullmatch(rf"({number}\.\d+)\s+(.+)", heading)
                    if heading_match and len(heading) < 110:
                        sections.append({"section": heading_match[1], "title": heading_match[2], "page": page})
                modules.append({
                    "id": f"m{number}", "title": title, "archive": archive.name,
                    "path": item, "pages": len(content), "topics": sections,
                })
                pages[number] = content
    modules.sort(key=lambda module: int(module["id"][1:]))
    if [m["id"] for m in modules] != [f"m{i}" for i in range(1, 9)]:
        raise ValueError("Expected the eight numbered DEVASC slide decks in sources/.")
    return modules, pages, archives


if __name__ == "__main__":
    catalog, _, _ = read_course()
    CATALOG.parent.mkdir(parents=True, exist_ok=True)
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Indexed {len(catalog)} modules and {sum(m['pages'] for m in catalog)} PDF pages.")
