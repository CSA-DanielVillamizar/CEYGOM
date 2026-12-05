import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { allSlugs, fichaModel, FIELD_DEFS, loadCatalog, loadEstado, loadMedidas, printable, ROOT } from "./model.mjs";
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
      const medidas = d.specs ? null : loadMedidas()[slug];
      // measures read from the 2009-2011 sheet only where the catalog has none; the catalog's own table wins
      if (!medidas) {
        expect(model.references.map((r) => [r.code, r.text]), slug).toEqual(d.references.map((r) => [r.code, r.text]));
        expect(model.columns, slug).toEqual(d.specs?.columns ?? []);
        for (const r of model.references) expect(r.values, `${slug} ${r.code}`).toEqual(d.specs?.rows[r.code] ?? []);
      } else {
        expect(model.columns, slug).toEqual(medidas.columns);
        for (const ref of d.references) expect(model.references.some((r) => r.code === ref.code && r.text === ref.text), `${slug} ${ref.code}`).toBe(true);
      }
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

describe("the sheets are published for the client's review", () => {
  it("the review state covers every product: published, and none approved yet", () => {
    const estado = loadEstado();
    expect(Object.keys(estado).sort()).toEqual(allSlugs(catalog).sort());
    for (const [slug, e] of Object.entries(estado)) {
      expect(e.aprobada, slug).toBe(false);
      expect(e.revisadoPor, slug).toBeNull();
      expect(e.publicada, slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("every product has its sheet at /fichas/<line>/<product>.pdf, and the size the page shows is the real one", () => {
    for (const slug of allSlugs(catalog)) {
      const d = catalog.PRODUCT_DETAILS[slug];
      const product = catalog.PRODUCTS.find((p) => p.slug === slug);
      expect(d.ficha, slug).toBeTruthy();
      expect(d.ficha.path, slug).toBe(`/fichas/${product.category}/${slug}.pdf`);
      const file = path.join(ROOT, "public", d.ficha.path);
      expect(fs.existsSync(file), slug).toBe(true);
      expect(d.ficha.sizeKb, slug).toBe(Math.round(fs.statSync(file).size / 1024));
    }
  });

  it("public/fichas holds only the line folders, and no site code reads the build folder or the generator", () => {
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

  it("tells a product that had a 2009-2011 sheet from one whose sheet is new, and keeps their revisions apart", () => {
    const fresh = ["gabinete-de-gas", "gabinete-de-incendio", "bandeja-fibra-optica", "multitoma-grado-hospitalario", "rack-abierto-de-pared"];
    const estado = loadEstado();
    for (const slug of allSlugs(catalog)) {
      const isNew = fresh.includes(slug);
      expect(fichaModel(slug, catalog).hasLegacySheet, slug).toBe(!isNew);
      // revision 02 = the next version of the old document; a first sheet stays at 01 (even after publishing again)
      expect(estado[slug].revision, slug).toBe(isNew ? "01" : "02");
    }
  });

  it("the 2009-2011 sheets are kept in docs/fichas-2009-2011, where the measures are read from", () => {
    const old = path.join(ROOT, "docs/fichas-2009-2011");
    const count = fs.readdirSync(old).flatMap((line) => fs.readdirSync(path.join(old, line))).filter((f) => f.endsWith(".pdf")).length;
    expect(count).toBe(45);
  });
});

describe("the sheet template", () => {
  it("a published sheet has no watermark and no draft label, and prints the data the draft prints", async () => {
    const ctx = { catalog, mode: "publicada", siteUrl: "https://electrometalicasceygom.com", qrBase: "https://example.test" };
    const html = await fichaHtml(fichaModel("canaleta", catalog), ctx);
    const draft = await fichaHtml(fichaModel("canaleta", catalog), { ...ctx, mode: "borrador" });
    expect(html).not.toContain("BORRADOR");
    expect(html).not.toContain('class="mark"');
    expect(html).toMatch(/Rev\. 0\d · \d{4}-\d{2}-\d{2}/);
    expect(draft).toContain("BORRADOR");
    expect(html.match(/<tr>/g)?.length).toBe(draft.match(/<tr>/g)?.length);
  }, 60_000);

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
});

describe("the picture of each sheet is the product's own", () => {
  const withPhoto = () => allSlugs(catalog).map((slug) => fichaModel(slug, catalog));

  it("goes real photo, then the image of its own sheet, then the line drawing of its family", () => {
    expect(fichaModel("rack-de-piso", catalog).photo.kind).toBe("foto");
    expect(fichaModel("bandeja-cruz", catalog).photo.kind).toBe("ficha");
    expect(fichaModel("canaleta-tapas-triples", catalog).photo.kind).toBe("ficha");
    // no sheet image and no photo: only these two
    const drawings = withPhoto().filter((m) => m.photo.kind === "dibujo").map((m) => m.slug).sort();
    expect(drawings).toEqual(["bandeja-curva-horizontal-90", "rack-abierto-de-pared"]);
  });

  it("only a line drawing is marked as illustrative, and every picture file exists", () => {
    for (const m of withPhoto()) {
      expect(m.photo.illustrative, m.slug).toBe(m.photo.kind === "dibujo");
      expect(fs.existsSync(path.join(ROOT, m.photo.file)), `${m.slug}: ${m.photo.file}`).toBe(true);
    }
  });

  it("each cut-out photo is used by one product only", () => {
    const seen = new Map();
    for (const m of withPhoto().filter((x) => x.photo.kind === "foto")) {
      expect(seen.get(m.photo.file), `${m.slug} repeats the photo of ${seen.get(m.photo.file)}`).toBeUndefined();
      seen.set(m.photo.file, m.slug);
    }
  });

  it("labels a drawing as illustrative and nothing else", async () => {
    const ctx = { catalog, mode: "borrador", siteUrl: "https://electrometalicasceygom.com" };
    expect(await fichaHtml(fichaModel("rack-abierto-de-pared", catalog), ctx)).toContain("Imagen ilustrativa");
    for (const slug of ["bandeja-cruz", "rack-de-piso"]) expect(await fichaHtml(fichaModel(slug, catalog), ctx)).not.toContain("Imagen ilustrativa");
  }, 60_000);
});

describe("measures read from the 2009-2011 sheets", () => {
  const crudo = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/fichas/medidas/crudo.json"), "utf8"));

  it("are marked as coming from the old sheet and not verified", () => {
    for (const [slug, m] of Object.entries(loadMedidas())) {
      expect(m.source, slug).toBe("ficha 2009–2011");
      expect(m.verified, slug).toBe(false);
      const model = fichaModel(slug, catalog);
      expect(model.measures === null || (model.measures.source === "ficha 2009–2011" && model.measures.verified === false), slug).toBe(true);
    }
  });

  it("nothing is invented: every value is one printed in the sheet, and a missing one stays empty", () => {
    for (const [slug, m] of Object.entries(loadMedidas())) {
      const printed = crudo[slug].rows;
      expect(m.columns, slug).toEqual(crudo[slug].columns);
      for (const r of m.references) {
        if (r.values.every((v) => v === null)) continue;
        expect(printed.some((p) => JSON.stringify(p.valores) === JSON.stringify(r.values)), `${slug} ${r.code}: ${JSON.stringify(r.values)}`).toBe(true);
      }
    }
  });

  it("an empty cell is listed for the client to confirm", () => {
    const m = loadMedidas()["patch-panel"];
    expect(m.empty.length).toBe(m.references.length); // "Ancho total" is blank in the sheet, for every row
    expect(m.empty.every((e) => e.column.startsWith("Ancho total"))).toBe(true);
    const model = fichaModel("patch-panel", catalog);
    expect(model.references[0].values[0]).toBe("");
    expect(model.measures.empty.length).toBe(m.empty.length);
  });

  it("give the products whose old sheet has a measure table their columns", () => {
    for (const slug of ["bandeja-cruz", "soporte-aereo", "rack-de-piso", "canaleta-tapas-triples", "bandeja-reduccion-simetrica"]) {
      expect(fichaModel(slug, catalog).columns.length, slug).toBeGreaterThan(0);
    }
    expect(fichaModel("bandeja-reduccion-simetrica", catalog).columns).toEqual(["Altura total (H) (mm)", "Ancho (A1) (mm)", "Ancho (A2) (mm)", "Altura útil (mm)"]);
  });
});
