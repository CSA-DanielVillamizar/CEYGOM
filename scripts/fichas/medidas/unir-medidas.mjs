// Matches the rows read from the 2009-2011 sheets (crudo.json, made by extraer-medidas.py) with the references of the catalog and
// writes medidas.json, the measures that the technical-sheet generator prints for the products whose catalog entry has no
// measure columns. Nothing is invented: a reference without a row in its sheet keeps empty cells, and the report says so.
//
//   node scripts/fichas/medidas/unir-medidas.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "../model.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const crudo = JSON.parse(fs.readFileSync(path.join(dir, "crudo.json"), "utf8"));
const catalog = await loadCatalog();

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9*]/g, "");
const out = {};
const report = [];

for (const [slug, sheet] of Object.entries(crudo)) {
  const details = catalog.PRODUCT_DETAILS[slug];
  if (!details) {
    report.push(`${slug}: no está en el catálogo`);
    continue;
  }
  if (details.specs) continue; // the catalog already has its measure columns
  const refs = details.references;
  const rows = sheet.rows.map((r) => ({ ...r, used: false }));
  const result = { columns: sheet.columns, source: "ficha 2009–2011", verified: false, references: [], empty: [], missing: [] };
  const take = (ref) => {
    // 1) same code, when the code is unique in the sheet; 2) same description
    const byCode = ref.code ? rows.filter((r) => !r.used && r.codigo === ref.code) : [];
    let row = byCode.length === 1 ? byCode[0] : undefined;
    if (!row) {
      const t = norm(ref.text);
      const same = rows.filter((r) => !r.used && (norm(r.descripcion) === t || t.startsWith(norm(r.descripcion)) || norm(r.descripcion).startsWith(t)));
      row = same.find((r) => !ref.code || !r.codigo || r.codigo === ref.code) ?? same[0];
    }
    if (row) row.used = true;
    return row;
  };
  if (refs.length > 0) {
    for (const ref of refs) {
      const row = take(ref);
      if (!row) {
        result.missing.push(ref.code);
        result.references.push({ code: ref.code, text: ref.text, values: sheet.columns.map(() => null) });
        continue;
      }
      result.references.push({ code: ref.code, text: ref.text, values: row.valores });
      sheet.columns.forEach((c, i) => row.valores[i] == null && result.empty.push({ code: ref.code, column: c }));
    }
    const left = rows.filter((r) => !r.used);
    if (left.length) report.push(`${slug}: la ficha trae ${left.length} fila(s) que el catálogo no tiene: ${left.map((r) => r.codigo ?? r.descripcion).join(", ")}`);
  } else {
    // The catalog has no reference table for this product (its sheet could not be read as text): the sheet's own rows are used.
    for (const r of rows) {
      result.references.push({ code: r.codigo ?? "", text: r.descripcion, values: r.valores });
      sheet.columns.forEach((c, i) => r.valores[i] == null && result.empty.push({ code: r.codigo ?? r.descripcion, column: c }));
    }
    result.fromSheet = true;
    report.push(`${slug}: el catálogo no tiene referencias; se usan las ${rows.length} filas de la ficha${rows.some((r) => !r.codigo) ? " (la ficha no imprime el código)" : ""}`);
  }
  if (result.missing.length) report.push(`${slug}: sin fila en la ficha para ${result.missing.join(", ")}`);
  out[slug] = result;
}

fs.writeFileSync(path.join(dir, "medidas.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`${Object.keys(out).length} productos con medidas de ficha`);
for (const l of report) console.log(" -", l);
