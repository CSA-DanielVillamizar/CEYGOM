"""Finishes the published sheets (called by build.mjs --mode publicada).

    python scripts/fichas/publicar.py <out>

Reads <out>/modelos.json and <out>/raw/<slug>.pdf and writes <out>/publicadas/<slug>.pdf with its metadata (title, author, language
es-CO). It stops if any sheet still has the draft watermark or a placeholder in its text.
Needs: pip install pypdf
"""
import json
import sys
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, TextStringObject

AUTHOR = "Electro Metálicas Ceygom S.A.S."
out = Path(sys.argv[1])
models = json.loads((out / "modelos.json").read_text(encoding="utf-8"))
(out / "publicadas").mkdir(exist_ok=True)

bad = []
for m in models:
    reader = PdfReader(out / "raw" / f"{m['slug']}.pdf")
    text = " ".join(page.extract_text() or "" for page in reader.pages)
    if "BORRADOR" in text or "PARA REVISI" in text or "VALIDAR" in text or "__" in text:
        bad.append(m["slug"])
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.add_metadata({"/Title": f"Ficha técnica · {m['name']}", "/Author": AUTHOR, "/Subject": f"Ficha técnica · {m['categoryLabel']}"})
    writer._root_object[NameObject("/Lang")] = TextStringObject("es-CO")
    writer.compress_identical_objects()
    with open(out / "publicadas" / f"{m['slug']}.pdf", "wb") as f:
        writer.write(f)

if bad:
    sys.exit("These sheets still show draft text: " + ", ".join(bad))
sizes = [(p.stat().st_size // 1024, p.name) for p in (out / "publicadas").glob("*.pdf")]
print(f"publicadas: {len(sizes)}, mayor {max(sizes)[0]} KB ({max(sizes)[1]})")
