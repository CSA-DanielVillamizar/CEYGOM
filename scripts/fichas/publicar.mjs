// Publishes the technical sheets: builds the 50 PDFs without the draft watermark, copies each to public/fichas/<line>/<slug>.pdf
// (the address the product page and the old links already use), updates the size shown on the product page in the catalog
// (packages/shared/catalog-details.ts) and records the publication date in scripts/fichas/estado.json.
//
//   node scripts/fichas/publicar.mjs [--qr <url>]
//
// The QR of each sheet points to the live site (default: the production address); the brand domain is what the footer prints.
// Regenerate with the new address when the domain changes (docs/cambio-de-dominio.md).
// The 2009-2011 sheets stay in docs/fichas-2009-2011/ (scripts/fichas/medidas/ reads the measures from them).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { hadOldSheet, loadCatalog, ROOT } from "./model.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const qr = arg("qr", process.env.PUBLIC_SITE_URL ?? "https://thankful-sky-016632b10.1.azurestaticapps.net");
const out = path.join(ROOT, "build/fichas-publicadas");
fs.rmSync(out, { recursive: true, force: true });

const estadoFile = path.join(ROOT, "scripts/fichas/estado.json");
const readEstado = () => JSON.parse(fs.readFileSync(estadoFile, "utf8"));
const writeEstado = (estado) => fs.writeFileSync(estadoFile, JSON.stringify(estado, null, 2) + "\n");

// Revision: the old sheet was "version 01" of its document (FT-MYV-xx): the published one is the next revision, 02. A product that had
// no document starts at 01. This is written before building so that the PDF prints it.
const catalog = await loadCatalog();
const before = readEstado();
// "Had a document" is decided by the archived 2009-2011 file, not by the catalog link: the five products that got their first sheet now have
// a link too, and publishing again must not turn their revision into 02.
const product = (slug) => catalog.PRODUCTS.find((p) => p.slug === slug);
for (const slug of Object.keys(catalog.PRODUCT_DETAILS)) {
  if (before[slug] && before[slug].revision === "01" && hadOldSheet(product(slug))) before[slug].revision = "02";
}
writeEstado(before);

const build = spawnSync(process.execPath, [path.join(ROOT, "scripts/fichas/build.mjs"), "--mode", "publicada", "--out", out, "--qr", qr], { stdio: "inherit" });
if (build.status !== 0) throw new Error("build.mjs failed");

const models = JSON.parse(fs.readFileSync(path.join(out, "modelos.json"), "utf8"));
const sizes = {};
for (const m of models) {
  const dir = path.join(ROOT, "public/fichas", m.category);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${m.slug}.pdf`);
  fs.copyFileSync(path.join(out, "publicadas", `${m.slug}.pdf`), file);
  sizes[m.slug] = { path: `/fichas/${m.category}/${m.slug}.pdf`, sizeKb: Math.round(fs.statSync(file).size / 1024) };
}

// Catalog: every product now has its sheet (the 5 that had none too). The document code FT-MYV-xx of the old sheet is kept: the new
// sheet is its next revision and prints that code.
const detailsFile = path.join(ROOT, "packages/shared/catalog-details.ts");
let text = fs.readFileSync(detailsFile, "utf8");
const FICHA = /"ficha": (null|\{[^}]*\}),/;
for (const [slug, f] of Object.entries(sizes)) {
  const start = text.indexOf(`\n  "${slug}": {`);
  if (start < 0) throw new Error(`catalog-details.ts has no entry for ${slug}`);
  const next = text.indexOf('\n  "', start + 5);
  const end = next < 0 ? text.length : next;
  const block = text.slice(start, end);
  const found = FICHA.exec(block);
  if (!found) throw new Error(`no "ficha" in the entry of ${slug}`);
  const old = /"code": ("[^"]*"|null)/.exec(found[1]);
  const code = old ? old[1] : "null";
  const ficha = `"ficha": {\n      "path": "${f.path}",\n      "code": ${code},\n      "sizeKb": ${f.sizeKb}\n    },`;
  text = text.slice(0, start) + block.replace(FICHA, ficha) + text.slice(end);
}
fs.writeFileSync(detailsFile, text);

// Publication date: published for the client's review (not approved yet).
const estado = readEstado();
const today = new Date().toISOString().slice(0, 10);
for (const slug of Object.keys(sizes)) estado[slug] = { ...estado[slug], publicada: estado[slug].publicada ?? today };
writeEstado(estado);

console.log(`${models.length} fichas publicadas en public/fichas; QR a ${qr}`);
