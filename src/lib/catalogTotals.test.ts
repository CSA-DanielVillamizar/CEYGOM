import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PRODUCTS } from "@shared/catalog";
import { PRODUCT_DETAILS } from "@shared/catalog-details";
import { CATALOG_TOTALS, catalogTotals } from "./catalogTotals";

describe("catalogTotals", () => {
  it("counts products with a page, their references and their data sheets from the catalog data", () => {
    const pages = PRODUCTS.filter((p) => PRODUCT_DETAILS[p.slug]);
    expect(CATALOG_TOTALS.products).toBe(pages.length);
    expect(CATALOG_TOTALS.references).toBe(pages.flatMap((p) => PRODUCT_DETAILS[p.slug]!.references).length);
    expect(CATALOG_TOTALS.sheets).toBe(pages.filter((p) => PRODUCT_DETAILS[p.slug]!.ficha).length);
    expect(catalogTotals()).toEqual(CATALOG_TOTALS);
  });
  it("has real, consistent figures", () => {
    expect(CATALOG_TOTALS.products).toBeGreaterThan(0);
    expect(CATALOG_TOTALS.references).toBeGreaterThanOrEqual(CATALOG_TOTALS.products);
    expect(CATALOG_TOTALS.sheets).toBeLessThanOrEqual(CATALOG_TOTALS.products);
  });
  it("the home page and /empresa/ read the same function and type no catalog figure by hand", () => {
    for (const page of ["src/pages/index.astro", "src/pages/empresa.astro"]) {
      const source = readFileSync(new URL(`../../${page}`, import.meta.url), "utf8");
      expect(source, page).toContain("CATALOG_TOTALS");
      expect(source, page).not.toMatch(/>\s*(369|49|44|45|50)\s*</);
    }
  });
});
