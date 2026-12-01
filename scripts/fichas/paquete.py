"""Finishes the review package of the technical sheets (called by build.mjs).

    python scripts/fichas/paquete.py <out>

Reads <out>/modelos.json and <out>/raw/*.pdf and writes:
  borradores/<slug>.pdf        each draft with its metadata (title, author, language es-CO)
  Paquete-revision-fichas.pdf  cover + every draft, with bookmarks, for the client
  Hoja-revision-fichas.xlsx    the review sheet: one row per datum with "Dato actual", "Corrección" and "OK"
Needs: pip install pypdf openpyxl
"""
import json
import sys
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, TextStringObject

AUTHOR = "Electro Metálicas Ceygom S.A.S."
out = Path(sys.argv[1])
models = json.loads((out / "modelos.json").read_text(encoding="utf-8"))


def with_metadata(writer: PdfWriter, title: str) -> None:
    writer.add_metadata({"/Title": title, "/Author": AUTHOR, "/Subject": "Borrador para revisión del cliente"})
    writer._root_object[NameObject("/Lang")] = TextStringObject("es-CO")


# 1. Each draft, with metadata.
for m in models:
    reader = PdfReader(out / "raw" / f"{m['slug']}.pdf")
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    with_metadata(writer, f"Ficha técnica · {m['name']}")
    writer.compress_identical_objects()
    with open(out / "borradores" / f"{m['slug']}.pdf", "wb") as f:
        writer.write(f)

# 2. The package: cover + all drafts, with bookmarks.
package = PdfWriter()
cover = PdfReader(out / "raw" / "_portada.pdf")
for page in cover.pages:
    package.add_page(page)
for m in models:
    start = len(package.pages)
    for page in PdfReader(out / "borradores" / f"{m['slug']}.pdf").pages:
        package.add_page(page)
    package.add_outline_item(f"{m['categoryLabel']} · {m['name']}", start)
with_metadata(package, "Paquete de revisión · Fichas técnicas")
package.compress_identical_objects()
with open(out / "Paquete-revision-fichas.pdf", "wb") as f:
    package.write(f)

# 3. The review sheet.
HEAD = PatternFill("solid", fgColor="16191D")
EDIT = PatternFill("solid", fgColor="FFF8E1")
wb = Workbook()


def sheet(ws, headers, widths, rows, edit_cols=()):
    ws.append(headers)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = HEAD
        c.alignment = Alignment(vertical="center", wrap_text=True)
    for r in rows:
        ws.append(r)
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(vertical="top", wrap_text=True)
            if c.column in edit_cols:
                c.fill = EDIT
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions


ws = wb.active
ws.title = "Instrucciones"
for line in [
    "Revisión de las nuevas fichas técnicas · Electro Metálicas Ceygom",
    "",
    "1. Abra el paquete PDF (Paquete-revision-fichas.pdf): son los borradores, uno por producto.",
    "2. Pestaña «Campos»: una fila por dato. «Dato actual» es lo que dice hoy la ficha anterior o el sitio.",
    "3. Si el dato es correcto, escriba «Sí» en la columna OK. Si no, escriba el valor correcto en «Corrección» y «No» en OK.",
    "4. Si «Dato actual» está vacío es porque no tenemos ese dato: escríbalo en «Corrección» (o déjelo vacío si no aplica).",
    "5. Pestaña «Referencias»: lo mismo para cada referencia (descripción y medidas).",
    "6. Pestaña «Medidas por confirmar»: medidas que la ficha de 2009–2011 no trae. Escriba el valor correcto en «Valor correcto» o deje la celda vacía si no aplica.",
    "7. Pestaña «Productos»: una fila por producto. Al terminar, escriba sus iniciales y la fecha, y marque «Sí» en «Ficha aprobada».",
    "",
    "Las celdas amarillas son las que usted completa. Una ficha solo se publica cuando está aprobada; mientras tanto la web sigue usando la ficha anterior.",
    "Las medidas van en milímetros. No se imprime ningún dato que usted no haya revisado.",
]:
    ws.append([line])
ws["A1"].font = Font(bold=True, size=13)
ws.column_dimensions["A"].width = 130
for row in ws.iter_rows():
    for c in row:
        c.alignment = Alignment(wrap_text=True, vertical="top")

yes_no = DataValidation(type="list", formula1='"Sí,No"', allow_blank=True)
campos = wb.create_sheet("Campos")
rows = []
for m in models:
    for f in m["fields"]:
        rows.append([m["slug"], m["name"], m["categoryLabel"], f["label"], f["value"] or "", f["source"] or "", "", ""])
    ms = m.get("measures")
    if ms:
        rows.append([m["slug"], m["name"], m["categoryLabel"], "Medidas por referencia (columnas)", ", ".join(m["columns"]), ms["source"], "", ""])
sheet(campos, ["Producto", "Nombre", "Línea", "Campo", "Dato actual", "Fuente", "Corrección", "OK"], [26, 30, 22, 34, 48, 18, 40, 8], rows, edit_cols=(7, 8))
campos.add_data_validation(yes_no)
yes_no.add(f"H2:H{campos.max_row}")

refs = wb.create_sheet("Referencias")
rows = []
for m in models:
    for r in m["references"]:
        dims = "; ".join(f"{c}: {v if v != '' else '(la ficha no lo trae)'}" for c, v in zip(m["columns"], r["values"]))
        rows.append([m["slug"], r["code"], r["text"], dims, "", ""])
sheet(refs, ["Producto", "Referencia", "Descripción actual", "Medidas actuales (mm)", "Corrección", "OK"], [26, 14, 44, 52, 40, 8], rows, edit_cols=(5, 6))
yes_no2 = DataValidation(type="list", formula1='"Sí,No"', allow_blank=True)
refs.add_data_validation(yes_no2)
yes_no2.add(f"F2:F{refs.max_row}")

vacias = wb.create_sheet("Medidas por confirmar")
rows = []
for m in models:
    ms = m.get("measures")
    if not ms:
        continue
    for e in ms.get("empty", []):
        rows.append([m["slug"], m["name"], e["code"], e["column"], "La ficha de 2009–2011 no trae este valor.", "", ""])
sheet(vacias, ["Producto", "Nombre", "Referencia", "Medida", "Qué pasa", "Valor correcto", "OK"], [26, 30, 16, 26, 44, 20, 8], rows, edit_cols=(6, 7))
yes_no4 = DataValidation(type="list", formula1='"Sí,No"', allow_blank=True)
vacias.add_data_validation(yes_no4)
yes_no4.add(f"G2:G{max(vacias.max_row, 2)}")

prods = wb.create_sheet("Productos")
rows = []
for m in models:
    photo = m["photo"]
    kind = photo.get("kind")
    img = {
        "foto": "Foto real",
        "ficha": "Imagen de la ficha anterior",
        "render": "Render ilustrativo (medidas según ficha)",
        "dibujo": "Dibujo de la familia (imagen ilustrativa)",
    }.get(kind, "Sin imagen")
    rows.append([m["slug"], m["name"], m["categoryLabel"], len(m["references"]), img, "Sí" if m["hasLegacySheet"] else "No", f"borradores/{m['slug']}.pdf", "", "", "", ""])
sheet(prods, ["Producto", "Nombre", "Línea", "N.º referencias", "Imagen actual", "Tiene ficha anterior", "Borrador", "Ficha aprobada", "Revisó (iniciales)", "Fecha", "Comentarios"], [26, 32, 22, 12, 24, 14, 38, 12, 14, 12, 50], rows, edit_cols=(8, 9, 10, 11))
yes_no3 = DataValidation(type="list", formula1='"Sí,No"', allow_blank=True)
prods.add_data_validation(yes_no3)
yes_no3.add(f"H2:H{prods.max_row}")

wb.properties.title = "Hoja de revisión de fichas técnicas"
wb.properties.creator = AUTHOR
wb.save(out / "Hoja-revision-fichas.xlsx")

sizes = [(p.stat().st_size // 1024, p.name) for p in (out / "borradores").glob("*.pdf")]
print(f"borradores: {len(sizes)}, mayor {max(sizes)[0]} KB ({max(sizes)[1]}); paquete {(out / 'Paquete-revision-fichas.pdf').stat().st_size // 1024} KB; filas de revisión: {campos.max_row - 1} campos, {refs.max_row - 1} referencias, {vacias.max_row - 1} medidas por confirmar")
