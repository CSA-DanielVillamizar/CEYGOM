// Builds the technical sheets from the catalog data and the review package for the client.
//
//   node scripts/fichas/build.mjs --out build/fichas            drafts of every product + review package
//   node scripts/fichas/build.mjs --out build/fichas --only canaleta
//
// Output (in --out): borradores/<slug>.pdf (watermarked), modelos.json (what every sheet says, with its source),
// html/<slug>.html, and, through scripts/fichas/paquete.py, Paquete-revision-fichas.pdf and Hoja-revision-fichas.xlsx.
// NOTHING is written to public/ and NO page links a new sheet: a sheet reaches the site only when it is approved.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { allSlugs, fichaModel, loadCatalog, ROOT } from "./model.mjs";
import { fichaHtml } from "./template.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const out = path.resolve(arg("out", "build/fichas"));
const only = arg("only", null);
const mode = arg("mode", "borrador");
const siteUrl = process.env.PUBLIC_SITE_URL ?? "https://electrometalicasceygom.com";
// Where the QR of a published sheet points. The brand domain is printed in the footer; the QR must work today, so it points to the live site.
const qrBase = arg("qr", siteUrl);
const chrome = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"]
  .filter(Boolean)
  .find((p) => fs.existsSync(p));
if (!chrome) throw new Error("No Chrome/Edge found: set CHROME_PATH");
if (mode !== "borrador" && mode !== "publicada") throw new Error('Mode must be "borrador" (watermarked, for review) or "publicada" (the sheet that goes to public/fichas).');

function printPdf(htmlFile, pdfFile) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ceygom-chrome-"));
  const r = spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--user-data-dir=${profile}`, `--print-to-pdf=${pdfFile}`, "--virtual-time-budget=4000", `file:///${htmlFile.replace(/\\/g, "/")}`], { encoding: "utf8", timeout: 90_000 });
  fs.rmSync(profile, { recursive: true, force: true });
  if (!fs.existsSync(pdfFile)) throw new Error(`Chrome did not write ${pdfFile}: ${r.stderr?.slice(-300)}`);
}

const catalog = await loadCatalog();
const slugs = only ? [only] : allSlugs(catalog);
fs.mkdirSync(path.join(out, "html"), { recursive: true });
fs.mkdirSync(path.join(out, "raw"), { recursive: true });
fs.mkdirSync(path.join(out, "borradores"), { recursive: true });

const models = [];
for (const slug of slugs) {
  const model = fichaModel(slug, catalog);
  const htmlFile = path.join(out, "html", `${slug}.html`);
  fs.writeFileSync(htmlFile, await fichaHtml(model, { catalog, mode, siteUrl, qrBase }));
  printPdf(htmlFile, path.join(out, "raw", `${slug}.pdf`));
  models.push(model);
  process.stdout.write(`${slug} `);
}
console.log(`\n${models.length} ficha(s) impresas (${mode})`);

fs.writeFileSync(path.join(out, "modelos.json"), JSON.stringify(models, null, 1));

if (mode === "publicada") {
  // Published sheets: metadata and a check that no watermark text is left; the caller (publicar.mjs) copies them to public/fichas.
  const pub = spawnSync(process.env.PYTHON ?? "python", [path.join(ROOT, "scripts/fichas/publicar.py"), out], { stdio: "inherit" });
  if (pub.status !== 0) throw new Error("scripts/fichas/publicar.py failed (needs: pip install pypdf)");
  process.exit(0);
}

// Cover of the review package.
const cover = `<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><title>Paquete de revisión · Fichas técnicas</title><style>
@page{size:216mm 279mm;margin:20mm}body{font:400 11pt/1.5 sans-serif;color:#16191d}h1{font:800 24pt sans-serif}p{margin:4mm 0}.m{font:400 9pt monospace;color:#c8202a}</style></head><body>
<p class="m">ELECTRO METÁLICAS CEYGOM S.A.S. · FICHAS TÉCNICAS · BORRADOR</p><h1>Paquete de revisión de fichas técnicas</h1>
<p>Este PDF reúne los <b>${models.length} borradores</b> de las nuevas fichas técnicas, uno por producto, con la marca de agua «BORRADOR · PARA REVISIÓN». Ninguna está aprobada ni publicada: la web sigue usando las fichas anteriores hasta que el área técnica apruebe cada una.</p>
<p><b>Qué revisar.</b> Cada dato impreso viene de la ficha anterior (2009 a 2011) y de la información que ya tiene el sitio. Si falta una fila (peso, montaje, capacidad, medidas, accesorios), es porque no tenemos el dato y no lo inventamos.</p>
<p><b>Cómo corregir.</b> Use la hoja de cálculo <i>Hoja-revision-fichas.xlsx</i>: una fila por dato, con las columnas «Dato actual», «Corrección» y «OK». Marque «Sí» si el dato es correcto o escriba la corrección.</p>
<p><b>Imágenes.</b> Donde dice «Imagen ilustrativa» la foto no es del producto exacto. La columna de plano está pendiente: se usará el plano nuevo del cliente o, si no hay, el recorte de la ficha anterior.</p></body></html>`;
const coverHtml = path.join(out, "html", "_portada.html");
fs.writeFileSync(coverHtml, cover);
printPdf(coverHtml, path.join(out, "raw", "_portada.pdf"));

const py = spawnSync(process.env.PYTHON ?? "python", [path.join(ROOT, "scripts/fichas/paquete.py"), out], { stdio: "inherit" });
if (py.status !== 0) throw new Error("scripts/fichas/paquete.py failed (needs: pip install pypdf openpyxl)");
