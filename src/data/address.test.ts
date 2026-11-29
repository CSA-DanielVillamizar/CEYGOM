import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// The company address is written the same way everywhere it is shown to people: the footer, /contacto/, /empresa/,
// /pqrsf/, the privacy policy, the structured data and the e-mails of the Apps Script. (Google Maps search links use
// "#57-13" on purpose: it is a search query, not text.)
const FILES = [
  "src/layouts/Layout.astro",
  "src/pages/contacto.astro",
  "src/pages/empresa.astro",
  "src/pages/privacidad.astro",
  "src/data/legal.ts",
  "src/data/pqrsf.ts",
  "src/lib/organization.ts",
  "docs/integraciones/apps-script-leads.gs",
  "docs/integraciones/apps-script-pqrsf.gs",
];
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("company address", () => {
  it('is always "Calle 28 nro 57-13, Unidad Industrial de Belén" in the text people read', () => {
    let found = 0;
    for (const file of FILES) {
      for (const line of read(file).split(/\r?\n/)) {
        if (/encodeURIComponent|maps\/search/.test(line)) continue; // map search queries
        for (const m of line.matchAll(/Calle 28[^,"'<>]*57-13(?:, [^"'<>]*)?/g)) {
          found++;
          expect(m[0], `${file}: ${line.trim()}`).toMatch(/^Calle 28 nro 57-13, Unidad Industrial de Belén/);
        }
      }
    }
    expect(found).toBeGreaterThanOrEqual(6);
  });
});
