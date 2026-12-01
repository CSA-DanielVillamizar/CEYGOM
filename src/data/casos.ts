import type { ImageMetadata } from "astro";

// "Desarrollos y obras": real cases with the client's permission (photo, measures and one line of context).
// The block on the home page stays hidden until there are at least MIN_CASES; nothing is shown as pending.
export interface Caso {
  title: string;
  context: string;
  image: ImageMetadata;
  alt: string;
}

export const MIN_CASES = 3;
export const CASOS: Caso[] = [];
