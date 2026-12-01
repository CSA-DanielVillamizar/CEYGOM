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

/** What a product shows in place of a picture: its own cut-out photo, or the drawing of its family. */
export function visualFor(images: readonly { file: string; illustrative: boolean }[] | undefined): { kind: "foto"; file: string } | { kind: "dibujo" } {
  const first = images?.[0];
  return first && !first.illustrative && cutout(first.file) ? { kind: "foto", file: first.file } : { kind: "dibujo" };
}
