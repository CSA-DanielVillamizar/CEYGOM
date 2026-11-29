// Checks, against a running site, that every URL of the previous site answers a 301 to the right new URL.
// Use it on the Azure preview of a PR now, and on the real domain the day it is pointed here:
//
//   node scripts/verify-legacy-redirects.mjs https://electrometalicasceygom.com
//   node scripts/verify-legacy-redirects.mjs https://thankful-sky-016632b10-42.centralus.1.azurestaticapps.net
//
// It requests each old URL with the spelling a browser sends (spaces as %20) and does not follow the redirect.
import fs from "node:fs";
import { legacySheetRedirects } from "./legacy-redirects.mjs";

const base = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("Uso: node scripts/verify-legacy-redirects.mjs https://sitio");
  process.exit(2);
}

const PAGES = {
  "/index.html": "/",
  "/empresa.html": "/empresa/",
  "/productos.html": "/productos/",
  "/desarrollos.html": "/productos/#a-medida",
  "/ubicacion.html": "/contacto/",
  "/contacto.html": "/contacto/",
};
const hrefs = fs.readFileSync(new URL("./fixtures/legacy-sheet-hrefs.txt", import.meta.url), "utf8").split(/\r?\n/).filter(Boolean);
const sheets = legacySheetRedirects();

const cases = [
  ...Object.entries(PAGES).map(([from, to]) => ({ from, to })),
  ...hrefs.map((h) => ({ from: "/" + h.split(" ").join("%20"), to: sheets.get(decodeURIComponent(h)) })),
];

let bad = 0;
for (const { from, to } of cases) {
  const res = await fetch(base + from, { redirect: "manual", headers: { accept: "text/html,*/*" } });
  const location = res.headers.get("location") ?? "";
  const path = location.replace(/^https?:\/\/[^/]+/, "");
  const ok = res.status === 301 && path === to;
  if (!ok) bad++;
  console.log(`${ok ? "OK  " : "FALLO"} ${res.status} ${from}${ok ? "" : `  ->  ${location || "(sin Location)"}  (esperado ${to})`}`);
}
console.log(`\n${cases.length - bad} de ${cases.length} correctas.`);
process.exit(bad ? 1 : 0);
