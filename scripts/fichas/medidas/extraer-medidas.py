"""Reads the measure tables of the 2009-2011 technical sheets (docs/fichas-2009-2011/<line>/<slug>.pdf) and writes
scripts/fichas/medidas/crudo.json: for each sheet the measure columns and, for each row of its table, the code (when the
sheet prints one), the description and the values exactly as printed.

    python scripts/fichas/medidas/extraer-medidas.py

Then `node scripts/fichas/medidas/unir-medidas.mjs` matches these rows with the references of the catalog.
Nothing is invented: a value is written only when the sheet prints it, in the position it is printed.
Needs: pip install pymupdf
"""
import json
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent / "crudo.json"
CODE = re.compile(r"^[A-Z]{2,3}\d{2,4}[A-Z]?$")
NUM = re.compile(r"^\d+([.,]\d+)?$")

# Measure columns, as titled in each sheet (the sheets give millimetres: "Nota: medidas en milímetros").
MM = " (mm)"
H_A_U = ["Altura total (H)" + MM, "Ancho (A)" + MM, "Altura útil" + MM]
A_H_C = ["Ancho (A)" + MM, "Alto (H)" + MM, "Calibre"]
A_H_L_C = ["Ancho (A)" + MM, "Alto (H)" + MM, "Longitud (L)" + MM, "Calibre"]
ANCHO_TOTAL = ["Ancho total" + MM, "Ancho (A)" + MM, "Alto (H)" + MM, "Fondo (F)" + MM]
A_A_F = ["Ancho" + MM, "Alto" + MM, "Fondo" + MM]
COLUMNS = {
    "bandeja-cruz": H_A_U,
    "bandeja-curva-horizontal-45": H_A_U,
    "bandeja-curva-horizontal-90": H_A_U,
    "bandeja-curva-vertical-exterior": H_A_U,
    "bandeja-curva-vertical-interior": H_A_U,
    "bandeja-te": H_A_U,
    "bandeja-reduccion-asimetrica": ["Altura total (H)" + MM, "Ancho (A1)" + MM, "Ancho (A2)" + MM, "Altura útil" + MM],
    "bandeja-reduccion-simetrica": ["Altura total (H)" + MM, "Ancho (A1)" + MM, "Ancho (A2)" + MM, "Altura útil" + MM],
    "canaleta-cruz-ductos": A_H_C,
    "canaleta-curva-horizontal-exterior": A_H_C,
    "canaleta-curva-horizontal-interior": A_H_C,
    "canaleta-te": A_H_C,
    "canaleta-curva-horizontal": A_H_C,
    "canaleta-tapas-sencillas": A_H_L_C,
    "canaleta-tapas-sencillas-realzadas": A_H_L_C,
    "canaleta-tapas-dobles": A_H_L_C,
    "canaleta-tapas-dobles-realzadas": A_H_L_C,
    "canaleta-tapas-triples": A_H_L_C,
    "canaleta-tapas-triples-realzadas": A_H_L_C,
    "celda-transformador": ["Dimensiones"],
    "bandeja-19-pulgadas": ANCHO_TOTAL,
    "multitoma-19-pulgadas": ANCHO_TOTAL,
    "multitoma-5-salidas-dobles": ANCHO_TOTAL,
    "multitoma-5-salidas-dobles-reguladas": ANCHO_TOTAL,
    "organizador-tipo-varilla": ANCHO_TOTAL,
    "patch-panel": ANCHO_TOTAL,
    "rack-cerrado-abatible": ["Altura" + MM, "Ancho" + MM, "Fondo" + MM],
    "rack-cerrado-un-cuerpo": ["Altura" + MM, "Ancho" + MM, "Fondo" + MM],
    "rack-de-piso": ["Altura" + MM, "Ancho" + MM, "Fondo" + MM, "Altura total" + MM],
    "soporte-aereo": A_A_F,
    "soporte-peldano": A_A_F,
    "soporte-plancha": A_A_F,
    "soporte-repisa": A_A_F,
    "soporte-universal": A_A_F,
    # Sheets with a table but no measure column: the dimensions depend on the client's need.
    "equipo-medida-proteccion": [],
    "gabinete-contadores": [],
    "ml-proteccion": [],
}
# Already read by the catalog (it has its own measure columns): not repeated here.
SKIP = {"canaleta", "canaleta-te-ductos", "canaleta-curva-vertical", "canaleta-curva-vertical-exterior",
        "canaleta-curva-vertical-interior", "celda-seccionador", "bandeja-porta-cables"}


def txt(c):
    return re.sub(r"\s+", " ", c or "").strip()


IDENT_WORDS = ("referencia", "descripci", "especificaci", "modelo")


def header_centers(table):
    """x centre (and left edge) of every measure column of the header row, left to right. They come from the words printed in the
    header, grouped where there is a gap between titles; the pieces of a wrapped title stay together."""
    page = table.page
    words = page.get_text("words", clip=pymupdf.Rect(table.header.bbox))
    words = [w for w in words if txt(w[4]) and not txt(w[4]).lower().startswith(IDENT_WORDS)]
    # the first words of the row can be the reference / description titles: drop them (everything left of the first measure title)
    words.sort(key=lambda w: w[0])
    groups = []
    for w in words:
        if groups and w[0] - groups[-1][-1][2] < 7:
            groups[-1].append(w)
        else:
            groups.append([w])
    return [((g[0][0] + g[-1][2]) / 2, g[0][0], " ".join(x[4] for x in g)) for g in groups]


def read_table(pdf, slug):
    """Rows of the first measure table: (code, description, values). Each value goes to the column under which it is printed;
    a column with nothing printed stays empty (None)."""
    cols = COLUMNS[slug]
    k = len(cols)
    page = None
    for pg in pdf:
        for t in pg.find_tables().tables:
            head = txt(pg.get_text("text", clip=t.header.bbox)) if t.header else ""
            if "Referencia" in head or "Especificaci" in head or "Descripci" in head:
                if page is None:
                    page, table = pg, t
    if page is None:
        return None, ["la ficha no trae una tabla que se pueda leer"]
    table.page = page
    notes = []
    centers = header_centers(table) if k else []
    if k and len(centers) != k:
        return None, [f"el encabezado tiene {len(centers)} columnas de medida y se esperaban {k}: {[c[2] for c in centers]}"]
    out = []
    for row in table.rows[1:]:
        if not row.bbox:
            continue
        words = page.get_text("words", clip=pymupdf.Rect(row.bbox))
        words.sort(key=lambda w: (round(w[1]), w[0]))
        if not words:
            continue
        x_values = (min(c[1] for c in centers) - 6) if k else 10_000
        left = [w for w in words if (w[0] + w[2]) / 2 < x_values]
        right = [w for w in words if (w[0] + w[2]) / 2 >= x_values]
        tokens = [w[4] for w in left]
        code = tokens[0] if tokens and CODE.match(tokens[0]) else None
        if code:
            tokens = tokens[1:]
        values = [None] * k
        for w in right:
            if slug != "celda-transformador" and not NUM.match(w[4]):
                tokens.append(w[4])  # text printed in the description cell that runs under the first measure title
                continue
            xc = (w[0] + w[2]) / 2
            j = min(range(k), key=lambda i: abs(centers[i][0] - xc))
            values[j] = (values[j] + " " + w[4]) if values[j] else w[4]
        out.append({"codigo": code, "descripcion": " ".join(tokens), "valores": values})
    return out, notes


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    result, notes = {}, []
    for pdf_path in sorted((ROOT / "docs/fichas-2009-2011").glob("*/*.pdf")):
        slug = pdf_path.stem
        if slug in SKIP:
            continue
        if slug not in COLUMNS and slug != "encerramientos":
            notes.append(f"{slug}: sin definición de columnas")
            continue
        pdf = pymupdf.open(pdf_path)
        if slug == "encerramientos":
            text = " ".join(p.get_text() for p in pdf)
            m = re.search(r"Alto mm.*?Ancho mm.*?Fondo mm.*?(Hasta\s+\d+)\s+(Hasta\s+\d+)\s+(Hasta\s+\d+)", text, re.S)
            if not m:
                notes.append("encerramientos: no se encontró la fila de medidas")
                continue
            result[slug] = {"columns": ["Alto (mm)", "Ancho (mm)", "Fondo (mm)"], "rows": [{"codigo": "EM", "descripcion": "ENCERRAMIENTO METALICO", "valores": [re.sub(r"\s+", " ", g) for g in m.groups()]}]}
            continue
        rows, n = read_table(pdf, slug)
        if rows is None:
            notes += [f"{slug}: {m}" for m in n]
            result[slug] = {"columns": COLUMNS[slug], "rows": []}
            continue
        notes += [f"{slug}: {m}" for m in n]
        empties = sum(1 for r in rows for v in r["valores"] if v is None)
        if empties:
            notes.append(f"{slug}: {empties} celdas de medida vacías en la ficha")
        result[slug] = {"columns": COLUMNS[slug], "rows": rows}
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(result)} fichas leídas; {len(notes)} avisos")
    for n in notes:
        print(" -", n)


if __name__ == "__main__":
    main()
