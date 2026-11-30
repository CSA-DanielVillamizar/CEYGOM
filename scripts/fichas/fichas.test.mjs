import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { allSlugs, fichaModel, FIELD_DEFS, loadCatalog, loadEstado, loadRenders, printable, ROOT } from "./model.mjs";
import { fichaHtml, logoFiles } from "./template.mjs";

let catalog;
beforeAll(async () => {
  catalog = await loadCatalog();
}, 60_000);

describe("technical sheets come from the catalog data", () => {
  it("every product of the catalog has a sheet model that says what the product page says", () => {
    const slugs = allSlugs(catalog);
    expect(slugs.length).toBe(Object.keys(catalog.PRODUCT_DETAILS).length);
    for (const slug of slugs) {
      const model = fichaModel(slug, catalog);
      const d = catalog.PRODUCT_DETAILS[slug];
      expect(model.name, slug).toBe(catalog.PRODUCTS.find((p) => p.slug === slug).name);
      expect(model.references.map((r) => [r.code, r.text]), slug).toEqual(d.references.map((r) => [r.code, r.text]));
      expect(model.columns, slug).toEqual(d.specs?.columns ?? []);
      for (const r of model.references) expect(r.values, `${slug} ${r.code}`).toEqual(d.specs?.rows[r.code] ?? []);
      expect(model.fields.find((f) => f.key === "material").value, slug).toBe(d.material?.trim() || null);
      expect(model.fields.map((f) => f.key), slug).toEqual(FIELD_DEFS.map((f) => f.key));
    }
  });

  it("a data row exists only when there is data: nothing is invented", () => {
    for (const slug of allSlugs(catalog)) {
      for (const f of fichaModel(slug, catalog).fields) {
        if (f.value === null) expect(f.source, `${slug} ${f.key}`).toBeNull();
        else expect(f.source, `${slug} ${f.key}`).toBeTruthy();
      }
    }
    // Fields the catalog has no source for stay empty until the client provides them.
    const m = fichaModel("canaleta", catalog);
    for (const key of ["peso", "montaje", "accesoriosIncluidos", "cargaMaxima", "certificacion"]) expect(m.fields.find((f) => f.key === key).value).toBeNull();
  });

  it("a final sheet prints only verified fields; a draft prints what we have", () => {
    const m = fichaModel("canaleta", catalog);
    expect(m.fields.every((f) => !f.verified)).toBe(true);
    expect(m.fields.filter((f) => printable(f, "final"))).toEqual([]);
    expect(m.fields.filter((f) => printable(f, "borrador")).length).toBeGreaterThan(0);
    const verified = { ...m.fields[0], verified: true };
    expect(printable(verified, "final")).toBe(true);
  });
});

describe("no new sheet reaches the web before the client approves it", () => {
  it("the review state covers every product and none is approved", () => {
    const estado = loadEstado();
    expect(Object.keys(estado).sort()).toEqual(allSlugs(catalog).sort());
    for (const [slug, e] of Object.entries(estado)) {
      expect(e.aprobada, slug).toBe(false);
      expect(e.revisadoPor, slug).toBeNull();
    }
  });

  it("every sheet the site links is still an existing legacy sheet (/fichas/<line>/<product>.pdf)", () => {
    for (const [slug, d] of Object.entries(catalog.PRODUCT_DETAILS)) {
      if (!d.ficha) continue;
      const product = catalog.PRODUCTS.find((p) => p.slug === slug);
      expect(d.ficha.path, slug).toBe(`/fichas/${product.category}/${slug}.pdf`);
      expect(fs.existsSync(path.join(ROOT, "public", d.ficha.path)), slug).toBe(true);
    }
  });

  it("drafts are not under public/ and no site code mentions them", () => {
    const fichasDir = path.join(ROOT, "public/fichas");
    for (const entry of fs.readdirSync(fichasDir, { withFileTypes: true })) {
      expect(entry.isDirectory(), `public/fichas/${entry.name} must be a line folder, not a loose sheet`).toBe(true);
    }
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    for (const file of walk(path.join(ROOT, "src")).filter((f) => /\.(astro|ts|tsx)$/.test(f))) {
      const text = fs.readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/borradores\/|Paquete-revision-fichas|scripts\/fichas/);
    }
  });
});

describe("the sheet template", () => {
  it("uses the logo and the company data of the single sources, a watermark in drafts and es-CO", async () => {
    const html = await fichaHtml(fichaModel("canaleta", catalog), { catalog, mode: "borrador", siteUrl: "https://electrometalicasceygom.com" });
    const logo = logoFiles().negativo.replace(/\\/g, "/");
    expect(html).toContain(encodeURI(logo).replace(/^([A-Za-z]):/, "file:///$1:"));
    expect(html).toContain("BORRADOR · PARA REVISIÓN");
    expect(html).toContain('lang="es-CO"');
    expect(html).toContain("<title>Ficha técnica · Canaletas</title>");
    expect(html).toContain(catalog.LEGAL.legalName);
    expect(html).toContain(catalog.nitDisplay(catalog.LEGAL.nit));
    expect(html).toContain(catalog.LEGAL.phoneLabel);
    expect(html).toContain("Calle 28 # 57-13");
    expect(html).toContain("data:image/png;base64"); // the QR code
  });

  it("leaves out the notes and certification that wait for validation, and shows no placeholder", async () => {
    const html = await fichaHtml(fichaModel("canaleta", catalog), { catalog, mode: "borrador", siteUrl: "https://electrometalicasceygom.com" });
    expect(html).not.toMatch(/Tolerancias|VALIDAR|Certificaci|RETIE|__/);
    expect(html).not.toContain("Imágenes de referencia");
  });

  it("marks an illustrative photo as such", async () => {
    const html = await fichaHtml(fichaModel("rack-abierto-de-pared", catalog), { catalog, mode: "borrador", siteUrl: "https://electrometalicasceygom.com" });
    expect(html).toContain("Imagen ilustrativa");
    const real = await fichaHtml(fichaModel("canaleta", catalog), { catalog, mode: "borrador", siteUrl: "https://electrometalicasceygom.com" });
    expect(real).not.toContain("Imagen ilustrativa");
  });

  it("a 3D render takes the place of an illustrative picture only, is labelled as a render, and its file exists", async () => {
    for (const [slug, r] of Object.entries(loadRenders()).filter(([, e]) => !e.kind)) {
      expect(fs.existsSync(path.join(ROOT, "scripts/fichas/renders", r.file)), `${slug}: ${r.file}`).toBe(true);
      const first = catalog.PRODUCT_DETAILS[slug].images[0];
      expect(!first || first.illustrative, `${slug} already has a real photo: a render must not replace it`).toBe(true);
      const model = fichaModel(slug, catalog);
      expect(model.photo.kind).toBe("render");
      const html = await fichaHtml(model, { catalog, mode: "borrador", siteUrl: "https://electrometalicasceygom.com" });
      expect(html).toContain("Render ilustrativo, medidas según ficha");
      if (r.extra) expect(html).toContain(r.extra);
      expect(html).not.toContain("Imagen ilustrativa");
    }
  }, 60_000);

  it("a photo taken from the previous sheet stands in for an illustrative picture and is labelled as such", async () => {
    for (const [slug, r] of Object.entries(loadRenders()).filter(([, e]) => e.kind === "foto-ficha-anterior")) {
      expect(fs.existsSync(path.join(ROOT, "scripts/fichas/renders", r.file)), `${slug}: ${r.file}`).toBe(true);
      const first = catalog.PRODUCT_DETAILS[slug].images[0];
      expect(!first || first.illustrative, `${slug} already has a real photo`).toBe(true);
      const html = await fichaHtml(fichaModel(slug, catalog), { catalog, mode: "borrador", siteUrl: "https://electrometalicasceygom.com" });
      expect(html).toContain("Foto de la ficha anterior, por confirmar");
      if (r.second) {
        expect(fs.existsSync(path.join(ROOT, "scripts/fichas/renders", r.second.file)), `${slug}: ${r.second.file}`).toBe(true);
        expect(html).toContain("Render ilustrativo, medidas según ficha");
      }
      expect(html).not.toContain("Imagen ilustrativa");
    }
  }, 60_000);
});
