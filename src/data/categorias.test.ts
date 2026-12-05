import { describe, expect, it } from "vitest";
import { CATEGORIES, PRODUCTS } from "@shared/catalog";
import { LINE_PAGES } from "./categorias";
import { fitTitle, productTitle, TITLE_MAX } from "../lib/seo";

const FORBIDDEN = /líderes|los mejores|calidad excelente|más que productos|soluciones integrales/i;

describe("páginas de línea", () => {
  const lines = Object.entries(LINE_PAGES) as [string, NonNullable<(typeof LINE_PAGES)[keyof typeof LINE_PAGES]>][];

  it("hay una página por cada línea del catálogo, salvo fabricación a medida", () => {
    expect(lines.map(([id]) => id).sort()).toEqual(CATEGORIES.filter((c) => c.id !== "a-medida").map((c) => c.id).sort());
  });

  it("el título y la descripción caben en el resultado de búsqueda y no se repiten", () => {
    const titles = new Set<string>(PRODUCTS.map((p) => productTitle(p.name, CATEGORIES.find((c) => c.id === p.category)!.label)));
    for (const [id, p] of lines) {
      expect(fitTitle([p.seoTitle]).length, id).toBeLessThanOrEqual(TITLE_MAX);
      expect(p.metaDescription.length, id).toBeLessThanOrEqual(155);
      expect(titles.has(p.seoTitle), `${id} repite un título`).toBe(false);
      titles.add(p.seoTitle);
    }
  });

  it("cada página tiene encabezado, de dos a tres párrafos y preguntas", () => {
    for (const [id, p] of lines) {
      expect(p.h1.length, id).toBeGreaterThan(10);
      expect(p.intro.length, id).toBeGreaterThanOrEqual(2);
      expect(p.intro.length, id).toBeLessThanOrEqual(3);
      expect(p.faqs.length, id).toBeGreaterThanOrEqual(2);
      for (const f of p.faqs) expect(f.q.endsWith("?") && f.a.length > 20, `${id}: ${f.q}`).toBe(true);
    }
  });

  it("no usa las palabras que la marca no dice", () => {
    for (const [id, p] of lines) expect(JSON.stringify(p), id).not.toMatch(FORBIDDEN);
  });
});
