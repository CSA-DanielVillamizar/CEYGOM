import type { ImageMetadata } from "astro";

// Illustrative renders per reference (canaletas), drawn from the dimensions in the company data sheet.
const renders = import.meta.glob<{ default: ImageMetadata }>("/src/assets/renders-canaletas/*.webp", { eager: true });

export function referenceRender(code: string): ImageMetadata | undefined {
  return renders[`/src/assets/renders-canaletas/${code}.webp`]?.default;
}
