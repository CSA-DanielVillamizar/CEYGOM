// The catalog figures shown on the home page and on /empresa/. ONE function, so both pages always agree and nobody
// types a number by hand: products and references are counted from the catalog data, and a data sheet is counted when
// the product has its PDF.
import { PRODUCTS } from "@shared/catalog";
import { PRODUCT_DETAILS } from "@shared/catalog-details";

export interface CatalogTotals {
  products: number;
  references: number;
  sheets: number;
}

export function catalogTotals(): CatalogTotals {
  const withPage = PRODUCTS.filter((p) => PRODUCT_DETAILS[p.slug]);
  return {
    products: withPage.length,
    references: withPage.reduce((n, p) => n + PRODUCT_DETAILS[p.slug]!.references.length, 0),
    sheets: withPage.filter((p) => PRODUCT_DETAILS[p.slug]!.ficha).length,
  };
}

export const CATALOG_TOTALS: CatalogTotals = catalogTotals();
