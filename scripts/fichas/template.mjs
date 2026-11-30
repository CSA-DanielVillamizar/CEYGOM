// HTML + print CSS of the technical sheet (Manual de marca 07.2, specification v1). Letter paper, one page when it fits,
// two at most in practice. Text stays real text (selectable) and fonts are embedded by the PDF printer.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { ROOT, printable } from "./model.mjs";

const require = createRequire(import.meta.url);
const QRCode = require("qrcode");
const sharp = require("sharp");

const cssStr = (v) => String(v).split("\\").join("\\\\").split('"').join("'");
const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const url = (p) => pathToFileURL(path.join(ROOT, p)).href;

/** The logo files come from src/data/brand.ts (the only place that knows which logo the site uses). */
export function logoFiles() {
  const source = fs.readFileSync(path.join(ROOT, "src/data/brand.ts"), "utf8");
  const pick = (name) => {
    const m = new RegExp(`import ${name} from "([^"]+)"`).exec(source);
    if (!m) throw new Error(`src/data/brand.ts has no "${name}" logo import`);
    return path.join(ROOT, "src/data", m[1]);
  };
  return { negativo: pick("negativo"), positivo: pick("positivo") };
}

const FONTS = `
@font-face{font-family:"Archivo";font-weight:700;src:url("${url("src/assets/fonts/archivo-118-700.woff2")}") format("woff2")}
@font-face{font-family:"Archivo";font-weight:800;src:url("${url("src/assets/fonts/archivo-118-800.woff2")}") format("woff2")}
@font-face{font-family:"IBM Plex Sans";font-weight:400;src:url("${url("node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2")}") format("woff2")}
@font-face{font-family:"IBM Plex Sans";font-weight:600;src:url("${url("node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2")}") format("woff2")}
@font-face{font-family:"IBM Plex Mono";font-weight:400;src:url("${url("node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2")}") format("woff2")}
`;

// Brand colors (manual 03): Grafito, Lámina, Galvanizado, RAL 7035, Rojo Ceygom.
const CSS = `
:root{--grafito:#16191d;--lamina:#5b636d;--galv:#9aa1aa;--ral:#d7d9d6;--rojo:#c8202a}
*{box-sizing:border-box;margin:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:216mm 279mm;margin:12mm 15mm 24mm 15mm;
  @bottom-left{content:var(--pie1) "\\A" var(--pie2);white-space:pre;font:400 7pt/1.35 "IBM Plex Sans",sans-serif;color:var(--grafito);border-top:3px solid var(--rojo);vertical-align:top;padding-top:2mm;width:68%}
  @bottom-center{content:" ";border-top:3px solid var(--rojo);width:0}
  @bottom-right{content:var(--rev) "\\A" "Pág. " counter(page) "/" counter(pages);white-space:pre;text-align:right;font:400 7pt/1.35 "IBM Plex Mono",monospace;color:var(--grafito);border-top:3px solid var(--rojo);vertical-align:top;padding-top:2mm}}
@page :first{margin-top:0}
body{font:400 9pt/1.35 "IBM Plex Sans",sans-serif;color:var(--grafito)}
.mark{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-33deg);white-space:nowrap;font:800 34pt "Archivo",sans-serif;letter-spacing:.02em;color:rgba(22,25,29,.10);z-index:9;pointer-events:none}
.band{height:22mm;margin:0 -15mm 7mm;padding:0 15mm;background:var(--grafito);display:flex;align-items:center;justify-content:space-between}
.band img{height:9mm}
.band .tag{text-align:right;font:400 8pt "IBM Plex Mono",monospace;color:var(--galv);text-transform:uppercase;letter-spacing:.08em}
.band .tag b{display:block;font-weight:400;color:#fff;margin-top:1mm}
.code{font:400 9pt "IBM Plex Mono",monospace;color:var(--rojo)}
h1{font:800 18pt/1.15 "Archivo",sans-serif;margin:1mm 0 1.5mm}
.media{margin:5mm 0 4mm;border:1px solid var(--ral);background:#fff;text-align:center;padding:3mm;position:relative}
.media img{max-width:100%;max-height:var(--img-h,60mm);object-fit:contain}
.media:has(.cap2){padding-top:9mm}
.media:has(.cap2) img{width:49%;max-width:49%}
.media:has(.cap2) .cap{max-width:46%}
.media .cap2{max-width:46%;text-align:right}
.media .cap2{position:absolute;right:3mm;top:2mm;font:400 7pt "IBM Plex Mono",monospace;color:var(--lamina)}
.media .cap{position:absolute;left:3mm;top:2mm;font:400 7pt "IBM Plex Mono",monospace;color:var(--lamina)}
h2{font:700 8.5pt "Archivo",sans-serif;text-transform:uppercase;letter-spacing:.06em;margin:4mm 0 1.5mm}
table{width:100%;border-collapse:collapse}
.spec td{padding:1.4mm 0;border-bottom:1px solid var(--ral);vertical-align:top}
.spec td:first-child{width:38%;font-size:8.5pt;color:var(--lamina)}
.spec td:last-child{font:400 8.5pt "IBM Plex Mono",monospace;color:var(--grafito)}
.refs{font-size:8pt}
.refs th{font:600 7.5pt "IBM Plex Sans",sans-serif;color:var(--lamina);text-align:left;padding:1.2mm 1.5mm;border-bottom:1.5px solid var(--grafito)}
.refs td{padding:1mm 1.5mm;border-bottom:1px solid var(--ral)}
.refs td.c{font-family:"IBM Plex Mono",monospace;white-space:nowrap}
.refs tr{break-inside:avoid}
thead{display:table-header-group}
.notes{font-size:7.5pt;color:var(--lamina);margin-top:3mm}
.custom{margin-top:5mm;padding:3.5mm 4mm;border:1.5px solid var(--rojo);border-top-right-radius:0;clip-path:polygon(0 0,calc(100% - 4mm) 0,100% 4mm,100% 100%,0 100%);display:flex;gap:4mm;align-items:center;break-inside:avoid}
.custom p{flex:1;font-size:9pt}
.custom img{width:22mm;height:22mm}
`;

export async function photoDataUri(file, kind = "foto") {
  const src = kind === "render" || kind === "foto-ficha-anterior" ? path.join(ROOT, "scripts/fichas/renders", file) : path.join(ROOT, "src/assets/productos", `${file}.webp`);
  if (!fs.existsSync(src)) return null;
  // Renders come with a wide white stage: trim it so the product, not the margin, fills the box.
  const base = kind === "render" ? sharp(src).trim({ threshold: 30 }).extend({ top: 10, bottom: 10, left: 14, right: 14, background: "#ffffff" }) : sharp(src);
  const buf = await base.resize({ width: 900, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

export async function qrDataUri(text) {
  return QRCode.toDataURL(text, { margin: 0, width: 220, color: { dark: "#16191d", light: "#ffffff" }, errorCorrectionLevel: "M" });
}

/**
 * @param model   fichaModel() result
 * @param ctx     { catalog, mode: "borrador" | "final", siteUrl }
 */
export async function fichaHtml(model, { catalog, mode, siteUrl }) {
  const { LEGAL, nitDisplay } = catalog;
  const logo = pathToFileURL(logoFiles().negativo).href;
  const photo = model.photo ? await photoDataUri(model.photo.file, model.photo.kind) : null;
  const second = model.photo?.second ? await photoDataUri(model.photo.second.file, "render") : null;
  const pageUrl = new URL(model.pagePath, siteUrl).toString();
  const qr = await qrDataUri(pageUrl);
  const rows = model.fields.filter((f) => printable(f, mode));
  const hasSpecs = model.columns.length > 0;
  const date = model.estado.fechaRevision ?? new Date().toISOString().slice(0, 10);
  const reviewer = model.estado.revisadoPor ? ` · Revisó: ${esc(model.estado.revisadoPor)}` : "";
  const rev = mode === "borrador" ? `Rev. ${model.estado.revision} · BORRADOR ${date}` : `Rev. ${model.estado.revision} · ${date}${reviewer}`;
  const address = LEGAL.address.replace(/,\s*Colombia$/, "");
  const host = new URL(siteUrl).host;
  // The photo shrinks as the table grows, so a sheet takes one page whenever it can.
  const n = model.references.length;
  const imgHeight = n <= 6 ? 70 : n <= 10 ? 52 : n <= 14 ? 40 : 34;
  const pie1 = `${LEGAL.legalName} · NIT ${nitDisplay(LEGAL.nit)}`;
  const pie2 = `${address} · ${LEGAL.phoneLabel} · ${host}`;

  const head = ["Referencia", "Descripción", ...model.columns];
  const body = model.references
    .map((r) => `<tr><td class="c">${esc(r.code)}</td><td>${esc(r.text)}</td>${model.columns.map((_, i) => `<td class="c">${esc(r.values[i] ?? "—")}</td>`).join("")}</tr>`)
    .join("");

  return `<!doctype html><html lang="es-CO"><head><meta charset="utf-8"><title>Ficha técnica · ${esc(model.name)}</title>
<style>${FONTS}${CSS}:root{--img-h:${imgHeight}mm;--rev:"${cssStr(rev)}";--pie1:"${cssStr(pie1)}";--pie2:"${cssStr(pie2)}"}</style></head><body>
${mode === "borrador" ? '<div class="mark">BORRADOR · PARA REVISIÓN</div>' : ""}
<header class="band"><img src="${logo}" alt="CEYGOM Electro Metálicas"><div class="tag">Ficha técnica<b>${esc(model.categoryLabel)}</b></div></header>
<p class="code">${esc(model.codeLine)}</p>
<h1>${esc(model.name)}</h1>
${photo ? `<div class="media">${model.photo.kind === "foto-ficha-anterior" ? '<span class="cap">Foto de la ficha anterior, por confirmar</span>' : model.photo.kind === "render" ? `<span class="cap">Render ilustrativo, medidas según ficha${model.photo.extra ? `. ${esc(model.photo.extra)}` : ""}</span>` : model.photo.illustrative ? '<span class="cap">Imagen ilustrativa</span>' : ""}<img src="${photo}" alt="${esc(model.name)}">${second ? `<img src="${second}" alt="Render de ${esc(model.name)}"><span class="cap2">Render ilustrativo, medidas según ficha${model.photo.second.extra ? `. ${esc(model.photo.second.extra)}` : ""}</span>` : ""}</div>` : ""}
${rows.length ? `<h2>Especificaciones</h2><table class="spec">${rows.map((f) => `<tr><td>${esc(f.label)}</td><td>${esc(f.value)}</td></tr>`).join("")}</table>` : ""}
${model.references.length ? `<h2>Referencias${hasSpecs ? " y medidas" : ""}</h2><table class="refs"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>` : ""}
${hasSpecs ? '<p class="notes">Medidas en milímetros.</p>' : ""}
<div class="custom"><p><b>¿Necesita otra medida, perforación o acabado?</b> Lo diseñamos y se lo mostramos en 3D antes de fabricar.</p><img src="${qr}" alt="Código QR a la página del producto"></div>
</body></html>`;
}
