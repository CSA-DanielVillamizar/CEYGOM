// Data model of a technical sheet (ficha técnica), built from the SAME catalog data the product pages use
// (packages/shared/catalog.ts, catalog-details.ts and src/data/legal.ts). Nothing here is typed by hand per product.
//
// Rules from the specification (docs/fichas.md):
// - every field carries its source and a `verified` flag; a row without a verified value is NOT printed in a final sheet;
// - a DRAFT (watermarked, for the client's review) prints the data we have, with its source, so the client can check it;
// - a missing value is never invented: the row is simply absent.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(import.meta.url);

/** Loads the TypeScript catalog by bundling it with esbuild into a temp module (no build step to keep in sync). */
export async function loadCatalog() {
  const { build } = require("esbuild");
  const outfile = path.join(os.tmpdir(), `ceygom-fichas-catalog-${process.pid}-${Date.now()}.cjs`);
  await build({
    stdin: {
      contents: [
        'export { CATEGORIES, PRODUCTS } from "./packages/shared/catalog.ts";',
        'export { PRODUCT_DETAILS } from "./packages/shared/catalog-details.ts";',
        'export { LEGAL, nitDisplay } from "./src/data/legal.ts";',
      ].join("\n"),
      resolveDir: ROOT,
      sourcefile: "fichas-entry.ts",
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile,
    logLevel: "error",
  });
  try {
    // CommonJS + require: a dynamic import() of a temp file is intercepted (and fails) when this runs under vitest.
    return require(outfile);
  } finally {
    fs.rmSync(outfile, { force: true });
  }
}

/** The fields of section 4.4, in the order of the specification. */
export const FIELD_DEFS = [
  { key: "material", label: "Material" },
  { key: "calibre", label: "Calibre o espesor" },
  { key: "acabado", label: "Acabado" },
  { key: "color", label: "Color estándar" },
  { key: "medidasExternas", label: "Medidas externas (alto × ancho × fondo, mm)" },
  { key: "medidasInternas", label: "Medidas internas o útiles" },
  { key: "capacidad", label: "Capacidad" },
  { key: "cargaMaxima", label: "Carga máxima" },
  { key: "peso", label: "Peso aproximado" },
  { key: "montaje", label: "Montaje o instalación" },
  { key: "accesoriosIncluidos", label: "Accesorios incluidos" },
  { key: "accesoriosOpcionales", label: "Accesorios opcionales" },
  { key: "certificacion", label: "Certificación" },
];

const FINISH_LABELS = { galvanizado: "Galvanizado", "pintura-electrostatica": "Pintura electrostática" };
const SOURCE_OLD = "ficha 2009–2011";

/**
 * Explicit 3D renders (scripts/fichas/renders/index.json: slug -> { file, extra }). Empty by default: a render is used only when
 * an entry says so, and it is always labelled as a render, never as a photo.
 */
export function loadRenders() {
  const file = path.join(ROOT, "scripts/fichas/renders/index.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}

const exists = (p) => fs.existsSync(path.join(ROOT, p));

/**
 * Whether the product had a sheet in 2009-2011. It is the archived file that says so, not the catalog's link: once the new sheet is
 * published every product has a link (docs/fichas-2009-2011/<line>/<slug>.pdf is the old document).
 */
export const hadOldSheet = (product) => exists(`docs/fichas-2009-2011/${product.category}/${product.slug}.pdf`);

/** Which line drawing stands in for a product that has neither a photo nor an image in its own sheet (same rule as the web: src/data/ilustraciones.ts). */
export function familyOf(product) {
  if (product.slug.startsWith("multitoma")) return "multitoma";
  return { "bandejas-portacables": "bandeja", canaletas: "canaleta", soportes: "soporte", "racks-comunicaciones": "rack" }[product.category] ?? "gabinete";
}

/**
 * The picture of a sheet, in the same order as the web (src/lib/productImages.ts, visualFor):
 *  a) the real photo, cut out (src/assets/recortes, from the brand team's delivery entrega/fotos);
 *  b) the image taken from the product's own 2009-2011 sheet (scripts/fichas/imagenes-fichas/<slug>.png);
 *  c) the line drawing of its family, labelled "Imagen ilustrativa" (only where there is nothing else).
 * A sheet never shows another product's picture.
 */
export function pickPhoto(product, details) {
  const first = details.images[0];
  if (first && !first.illustrative && exists(`src/assets/recortes/${first.file}.png`)) {
    return { kind: "foto", file: `src/assets/recortes/${first.file}.png`, illustrative: false };
  }
  if (exists(`scripts/fichas/imagenes-fichas/${product.slug}.png`)) {
    return { kind: "ficha", file: `scripts/fichas/imagenes-fichas/${product.slug}.png`, illustrative: false };
  }
  const render = loadRenders()[product.slug];
  if (render) return { kind: "render", file: `scripts/fichas/renders/${render.file}`, illustrative: false, extra: render.extra ?? null };
  const family = familyOf(product);
  if (!exists(`scripts/fichas/familias/${family}.svg`)) throw new Error(`No line drawing for the family "${family}" (${product.slug})`);
  return { kind: "dibujo", file: `scripts/fichas/familias/${family}.svg`, illustrative: true };
}

/**
 * Measures of the products whose catalog entry has no measure columns, read from the 2009-2011 sheets
 * (scripts/fichas/medidas/medidas.json, made by extraer-medidas.py and unir-medidas.mjs).
 */
export function loadMedidas() {
  const file = path.join(ROOT, "scripts/fichas/medidas/medidas.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}

/** Review state of a sheet. Starts unapproved: a sheet is approved only when the client says so (scripts/fichas/estado.json). */
export function loadEstado() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/fichas/estado.json"), "utf8"));
}

const gauge = (material) => {
  const m = /calibres?\s+([\d]+(?:\s*(?:y|,|e)\s*[\d]+)*)/i.exec(material ?? "");
  return m ? m[1].replace(/\s+/g, " ").trim() : null;
};

/** Value of each field we can read from the catalog data (null = we have nothing: the client fills it in). */
function fieldValues(details) {
  const finishes = details.finishes.map((f) => FINISH_LABELS[f] ?? f);
  const colors = details.colors.map((c) => c.name);
  return {
    material: details.material?.trim() || null,
    calibre: gauge(details.material),
    acabado: finishes.length ? finishes.join(" · ") : null,
    color: colors.length ? colors.join(" · ") : null,
  };
}

/** Whether an approved sheet may print a field: only verified values. Drafts print what we have. */
export const printable = (field, mode) => field.value !== null && (mode === "borrador" || mode === "publicada" || field.verified);

export function fichaModel(slug, catalog, estado = loadEstado()) {
  const { PRODUCTS, CATEGORIES, PRODUCT_DETAILS } = catalog;
  const product = PRODUCTS.find((p) => p.slug === slug);
  const details = PRODUCT_DETAILS[slug];
  if (!product || !details) throw new Error(`Unknown product: ${slug}`);
  const values = fieldValues(details);
  const fields = FIELD_DEFS.map((d) => {
    const value = values[d.key] ?? null;
    return { ...d, value, source: value === null ? null : SOURCE_OLD, verified: false };
  });
  const medidas = details.specs ? null : (loadMedidas()[slug] ?? null);
  const refs = medidas ? medidas.references.map((r) => ({ code: r.code, text: r.text })) : details.references;
  const columns = medidas ? medidas.columns : (details.specs?.columns ?? []);
  const rowValues = (r, i) => (medidas ? medidas.references[i].values.map((v) => v ?? "") : (details.specs?.rows[r.code] ?? []));
  const state = estado[slug] ?? { revision: "01", fechaRevision: null, revisadoPor: null, aprobada: false };
  return {
    slug,
    name: product.name,
    category: product.category,
    categoryLabel: CATEGORIES.find((c) => c.id === product.category)?.label ?? product.category,
    codeLine: refs.length === 0 ? "" : !refs[0].code ? `${refs.length} referencias` : refs.length === 1 ? `REF ${refs[0].code}` : `REF ${refs[0].code} a ${refs.at(-1).code} · ${refs.length} referencias`,
    fields,
    columns,
    // Where the measures come from: the catalog's own table, or the 2009-2011 sheet (never verified until the client says so).
    measures: columns.length ? { source: medidas ? medidas.source : SOURCE_OLD, verified: false, fromSheet: Boolean(medidas), empty: medidas?.empty ?? [] } : null,
    references: refs.map((r, i) => ({ code: r.code, text: r.text, values: rowValues(r, i) })),
    photo: pickPhoto(product, details),
    docCode: details.ficha?.code ?? null,
    hasLegacySheet: hadOldSheet(product),
    pagePath: `/productos/${product.category}/${slug}/`,
    estado: state,
  };
}

export const allSlugs = (catalog) => catalog.PRODUCTS.filter((p) => catalog.PRODUCT_DETAILS[p.slug]).map((p) => p.slug);
