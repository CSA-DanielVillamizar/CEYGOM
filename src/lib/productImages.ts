import type { ImageMetadata } from "astro";

// Optimized masters produced by scripts/catalog/import-catalog.mjs. Astro derives the delivered sizes at build time.
const images = import.meta.glob<{ default: ImageMetadata }>("/src/assets/productos/*.webp", { eager: true });

export function productImage(file: string): ImageMetadata {
  const found = images[`/src/assets/productos/${file}.webp`] ?? images["/src/assets/productos/placeholder.webp"];
  if (!found) throw new Error(`Missing product image: ${file}`);
  return found.default;
}

// Cut-out photos (transparent PNG from the brand team, scripts: none: Astro derives AVIF/WebP at build time).
// A photo is shown on the same RAL 7035 grey as the line drawings (components/ProductPhoto.astro).
const cutouts = import.meta.glob<{ default: ImageMetadata }>("/src/assets/recortes/*.png", { eager: true });

export function cutout(file: string): ImageMetadata | undefined {
  return cutouts[`/src/assets/recortes/${file}.png`]?.default;
}

// Image taken from the product's own technical sheet (brand team: entrega/imagenes-fichas), 1600x1200 on RAL 7035.
// The file name is the product slug.
const sheetImages = import.meta.glob<{ default: ImageMetadata }>("/src/assets/fichas-img/*.jpg", { eager: true });

export function sheetImage(slug: string): ImageMetadata | undefined {
  return sheetImages[`/src/assets/fichas-img/${slug}.jpg`]?.default;
}

export type Visual = { kind: "foto"; file: string } | { kind: "ficha"; slug: string } | { kind: "dibujo" };

/**
 * What a product shows in place of a picture, in this order:
 * 1. its own real photo, cut out (the first photo of the catalog, when it is not illustrative);
 * 2. the image taken from its own technical sheet;
 * 3. the line drawing of its family.
 */
export function visualFor(slug: string, images: readonly { file: string; illustrative: boolean }[] | undefined): Visual {
  const first = images?.[0];
  if (first && !first.illustrative && cutout(first.file)) return { kind: "foto", file: first.file };
  if (sheetImage(slug)) return { kind: "ficha", slug };
  return { kind: "dibujo" };
}
