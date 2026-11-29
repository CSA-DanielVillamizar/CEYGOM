// Redirects (301) from the URLs of the previous site (electrometalicasceygom.com today) to the new ones, for the day the
// domain is pointed at this site. The six old pages (.html) are kept by hand in public/staticwebapp.config.json (ADR-0007).
// The 45 data-sheet PDFs the old site published under "/Fichas tecnicas/<carpeta>/<archivo>.pdf" are generated here from
// scripts/catalog/manifest.json, so a new product or a renamed sheet cannot leave an old link without its redirect.
//
//   node scripts/legacy-redirects.mjs           show what the config should contain and whether it does
//   node scripts/legacy-redirects.mjs --write   update public/staticwebapp.config.json
//
// The old site served each sheet at /Fichas tecnicas/<Carpeta>/<Archivo>.pdf, with spaces. A route is written in both
// spellings (space and %20) because browsers and crawlers send the encoded one and the router's matching of encoded
// characters is the part most likely to differ between the emulator and Azure: tests/preview decide what stays.
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const manifestPath = fileURLToPath(new URL("scripts/catalog/manifest.json", root));
const configPath = fileURLToPath(new URL("public/staticwebapp.config.json", root));

/** Old paths (as published) whose sheet was replaced, or that never had a file. They no longer map 1:1 to the manifest. */
export const MANUAL = {
  // Replaced by the Anexo 10 sheets: the manifest now points at the new source file.
  "Fichas tecnicas/canaletas/FICHA TECNICA CANALETAS.pdf": "/fichas/canaletas/canaleta.pdf",
  "Fichas tecnicas/electrica/FICHATECNICAGABINETESDECONTADORES.pdf": "/fichas/linea-electrica/gabinete-contadores.pdf",
  "Fichas tecnicas/electrica/FICHATECNICAMLDEPROTECCIONES.pdf": "/fichas/linea-electrica/ml-proteccion.pdf",
  // The old link already answered 404 (manifest: "fichaNote"); the product page is the closest useful destination.
  "Fichas tecnicas/comunicaciones/FICHATECNICARACKABIERTODEPARE%202.pdf": "/productos/racks-comunicaciones/rack-abierto-de-pared/",
};

/** Where an unmatched old sheet link goes: the catalogue, where every sheet is reachable. */
export const FALLBACK = { route: "/Fichas*", redirect: "/productos/" };

export function legacySheetRedirects(manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"))) {
  const map = new Map();
  for (const p of manifest.products) {
    if (!p.ficha) continue;
    // "Soportes__FICHATECNICA....pdf" came from "/Fichas tecnicas/Soportes/FICHATECNICA....pdf" (download-source.mjs).
    const old = "Fichas tecnicas/" + p.ficha.replace("__", "/");
    if (p.ficha.startsWith("anexo10__")) continue; // Anexo 10 sheets are new: there was no old link
    map.set(old, `/fichas/${p.category}/${p.slug}.pdf`);
  }
  for (const [old, to] of Object.entries(MANUAL)) map.set(old, to);
  return map;
}

const enc = (s) => "/" + s.split(" ").join("%20");
const raw = (s) => "/" + s;

/** The route objects, in the order they belong in the config. */
export function expectedRoutes(manifest) {
  const out = [];
  for (const [old, to] of [...legacySheetRedirects(manifest)].sort(([a], [b]) => a.localeCompare(b))) {
    const spellings = new Set([raw(old), enc(old)]);
    for (const route of spellings) out.push({ route, redirect: to, statusCode: 301 });
  }
  out.push({ ...FALLBACK, statusCode: 301 });
  return out;
}

const isLegacy = (r) => r.route.startsWith("/Fichas");

// One route per line, like the hand-kept file: a reviewable diff instead of 500 reformatted lines.
const inline = (v) =>
  Array.isArray(v)
    ? `[${v.map(inline).join(", ")}]`
    : v && typeof v === "object"
      ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(", ")} }`
      : JSON.stringify(v);

export function serialize(config) {
  const { routes, ...rest } = config;
  const body = JSON.stringify(rest, null, 2).slice(1, -1); // keys after "routes", already indented by 2
  const lines = routes.map((r) => `    ${inline(r)}`).join(",\n");
  return `{\n  "routes": [\n${lines}\n  ],${body}\n}\n`;
}

export function applyToConfig(config, manifest) {
  const kept = config.routes.filter((r) => !isLegacy(r));
  // After the hand-kept .html redirects, before the cache headers.
  const at = kept.findIndex((r) => r.route === "/sw.js");
  const routes = [...kept.slice(0, at), ...expectedRoutes(manifest), ...kept.slice(at)];
  return { ...config, routes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const next = applyToConfig(config, manifest);
  const same = serialize(next) === fs.readFileSync(configPath, "utf8");
  if (process.argv.includes("--write")) {
    fs.writeFileSync(configPath, serialize(next));
    console.log(same ? "Sin cambios." : `Actualizado: ${next.routes.filter(isLegacy).length} rutas de fichas.`);
  } else {
    console.log(same ? "La configuración ya tiene todas las redirecciones." : "Faltan o sobran redirecciones: ejecute con --write.");
    process.exitCode = same ? 0 : 1;
  }
}
