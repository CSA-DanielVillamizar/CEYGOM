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
 * 3D renders that stand in for a photo while the client has none (scripts/fichas/renders/index.json: slug -> file).
 * A render only goes in where its measures come from the data sheet; it is always labelled as a render, never as a photo.
 */
export function loadRenders() {
  const file = path.join(ROOT, "scripts/fichas/renders/index.json");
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
export const printable = (field, mode) => field.value !== null && (mode === "borrador" || field.verified);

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
  const refs = details.references;
  const columns = details.specs?.columns ?? [];
  const image = details.images[0] ?? null;
  const render = loadRenders()[slug] ?? null;
  // A real photo is never replaced; a render only takes the place of an illustrative picture (or of none).
  const useRender = Boolean(render) && (!image || image.illustrative);
  const state = estado[slug] ?? { revision: "01", fechaRevision: null, revisadoPor: null, aprobada: false };
  return {
    slug,
    name: product.name,
    category: product.category,
    categoryLabel: CATEGORIES.find((c) => c.id === product.category)?.label ?? product.category,
    codeLine: refs.length === 0 ? "" : refs.length === 1 ? `REF ${refs[0].code}` : `REF ${refs[0].code} a ${refs.at(-1).code} · ${refs.length} referencias`,
    fields,
    columns,
    references: refs.map((r) => ({ code: r.code, text: r.text, values: details.specs?.rows[r.code] ?? [] })),
    photo: useRender
      ? { kind: render.kind ?? "render", file: render.file, illustrative: false, confirm: false, note: render.note ?? null, extra: render.extra ?? null, second: render.second ?? null }
      : image
        ? { kind: image.illustrative ? "ilustrativa" : "foto", file: image.file, illustrative: image.illustrative, confirm: image.confirm }
        : null,
    hasLegacySheet: Boolean(details.ficha),
    pagePath: `/productos/${product.category}/${slug}/`,
    estado: state,
  };
}

export const allSlugs = (catalog) => catalog.PRODUCTS.filter((p) => catalog.PRODUCT_DETAILS[p.slug]).map((p) => p.slug);
