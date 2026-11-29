import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { applyToConfig, expectedRoutes, FALLBACK, legacySheetRedirects, serialize } from "./legacy-redirects.mjs";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const config = JSON.parse(read("public/staticwebapp.config.json"));
const manifest = JSON.parse(read("scripts/catalog/manifest.json"));
// The 45 data-sheet links the old site published (snapshot of productos.html taken before the domain switch).
const oldHrefs = read("scripts/fixtures/legacy-sheet-hrefs.txt").split(/\r?\n/).filter(Boolean);
const redirects = config.routes.filter((r) => r.redirect);

describe("redirects from the previous site", () => {
  it("the config is exactly what the generator produces (run: node scripts/legacy-redirects.mjs --write)", () => {
    expect(serialize(applyToConfig(config, manifest))).toBe(read("public/staticwebapp.config.json"));
  });

  it("keeps the six old pages (.html) pointing at their new pages", () => {
    const expected = {
      "/index.html": "/",
      "/empresa.html": "/empresa/",
      "/productos.html": "/productos/",
      "/desarrollos.html": "/productos/#a-medida",
      "/ubicacion.html": "/contacto/",
      "/contacto.html": "/contacto/",
    };
    for (const [from, to] of Object.entries(expected)) {
      expect(redirects.find((r) => r.route === from), from).toMatchObject({ redirect: to, statusCode: 301 });
    }
  });

  it("every one of the 45 old data-sheet links has a redirect, in its plain and %20 spellings", () => {
    expect(oldHrefs).toHaveLength(45);
    const routes = new Set(redirects.map((r) => r.route));
    for (const href of oldHrefs) {
      expect(routes.has(`/${href}`) || routes.has(`/${href.split(" ").join("%20")}`), href).toBe(true);
    }
  });

  it("every destination exists: a published sheet, or a real product page", () => {
    const products = new Map(manifest.products.map((p) => [p.slug, p.category]));
    for (const r of redirects) {
      const to = r.redirect;
      if (to.startsWith("/fichas/")) {
        expect(fs.existsSync(new URL(`../public${to}`, import.meta.url)), `${r.route} -> ${to}`).toBe(true);
      } else if (to.startsWith("/productos/") && to.split("/").length > 3) {
        const [, , category, slug] = to.split("/");
        expect(products.get(slug), `${r.route} -> ${to}`).toBe(category);
      }
    }
  });

  it("uses permanent redirects and no route is listed twice", () => {
    expect(redirects.every((r) => r.statusCode === 301)).toBe(true);
    const routes = config.routes.map((r) => r.route);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it("an unmatched old sheet link falls back to the catalogue, after the specific ones", () => {
    const routes = config.routes.map((r) => r.route);
    expect(routes.indexOf(FALLBACK.route)).toBeGreaterThan(routes.indexOf("/Fichas tecnicas/Soportes/FICHATECNICASOPORTEAEREO.pdf"));
    expect(config.routes.find((r) => r.route === FALLBACK.route)).toMatchObject({ redirect: "/productos/", statusCode: 301 });
  });

  it("maps the sheets replaced by the Anexo 10 ones to the new files", () => {
    const map = legacySheetRedirects(manifest);
    expect(map.get("Fichas tecnicas/canaletas/FICHA TECNICA CANALETAS.pdf")).toBe("/fichas/canaletas/canaleta.pdf");
    expect(map.get("Fichas tecnicas/electrica/FICHATECNICAMLDEPROTECCIONES.pdf")).toBe("/fichas/linea-electrica/ml-proteccion.pdf");
    // the new sheets (Anexo 10) had no old link: nothing maps from them
    expect(expectedRoutes(manifest).some((r) => /anexo10/.test(r.route))).toBe(false);
  });
});
