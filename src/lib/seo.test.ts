import { describe, expect, it } from "vitest";
import { CATEGORIES, PRODUCTS } from "@shared/catalog";
import { productTitle, TITLE_MAX } from "./seo";

describe("títulos de producto", () => {
  const titles = PRODUCTS.map((p) => ({ slug: p.slug, title: productTitle(p.name, CATEGORIES.find((c) => c.id === p.category)!.label) }));

  it("caben en un resultado de búsqueda", () => {
    for (const t of titles) expect(t.title.length, `${t.slug}: ${t.title}`).toBeLessThanOrEqual(TITLE_MAX);
  });

  it("no se repiten entre productos", () => {
    const seen = new Map<string, string>();
    for (const t of titles) {
      expect(seen.get(t.title), `${t.slug} repite el título de ${seen.get(t.title)}: ${t.title}`).toBeUndefined();
      seen.set(t.title, t.slug);
    }
  });
});
