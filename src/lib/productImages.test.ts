import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PRODUCTS } from "@shared/catalog";
import { PRODUCT_DETAILS } from "@shared/catalog-details";
import { cutout, sheetImage, visualFor } from "./productImages";

const visual = (slug: string) => visualFor(slug, PRODUCT_DETAILS[slug]?.images);

describe("imagen de cada producto", () => {
  it("cada archivo de las imágenes de fichas es el slug de un producto", () => {
    const dir = path.resolve(__dirname, "../assets/fichas-img");
    const slugs = new Set(PRODUCTS.map((p) => p.slug));
    for (const f of fs.readdirSync(dir)) expect(slugs.has(f.replace(/\.jpg$/, "")), f).toBe(true);
  });

  it("la foto real recortada va primero, luego la imagen de la ficha y al final el dibujo de la familia", () => {
    expect(visual("rack-de-piso")).toEqual({ kind: "foto", file: "rack-piso-cerrado" });
    expect(visual("bandeja-cruz")).toEqual({ kind: "ficha", slug: "bandeja-cruz" });
    expect(visual("canaleta-tapas-triples")).toEqual({ kind: "ficha", slug: "canaleta-tapas-triples" });
    // no sheet image, no photo
    expect(visual("bandeja-curva-horizontal-90")).toEqual({ kind: "dibujo" });
    expect(visual("rack-abierto-de-pared")).toEqual({ kind: "dibujo" });
  });

  it("los productos sin ficha usan su foto real si la tienen", () => {
    for (const slug of ["gabinete-de-gas", "gabinete-de-incendio", "bandeja-fibra-optica", "multitoma-grado-hospitalario"]) {
      expect(sheetImage(slug), slug).toBeUndefined();
      expect(visual(slug).kind, slug).toBe("foto");
    }
  });

  it("cada foto recortada pertenece a su producto y no se reparte entre otros", () => {
    const owners = new Map<string, string[]>();
    for (const p of PRODUCTS) {
      const v = visual(p.slug);
      if (v.kind === "foto") owners.set(v.file, [...(owners.get(v.file) ?? []), p.slug]);
    }
    for (const [file, slugs] of owners) {
      expect(cutout(file), file).toBeDefined();
      expect(slugs.length, `${file} se usa en ${slugs.join(", ")}`).toBe(1);
    }
  });
});
