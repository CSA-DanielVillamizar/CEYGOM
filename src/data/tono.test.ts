import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// The site speaks to the reader as "usted". These second-person ("tú") forms must not appear in any text of the site.
const TUTEO = /\b(consúltala|consultala|escríbenos|escribenos|cuéntanos|cuentanos|envíanos|envianos|llámanos|llamanos|agrégalo|agregalo|pídela|pidela|pídelo|descárgala|descargala|descárgalo|solicítala|solicitala|solicítalo|contáctanos|contactanos|visítanos|visitanos|tu cotización|tus datos|tu proyecto|puedes|quieres|necesitas|tienes)\b/i;

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

describe("tono: trato de usted", () => {
  it("no hay formas de tuteo en las páginas, componentes ni datos", () => {
    const root = path.resolve(__dirname, "../..");
    const files = [...walk(path.join(root, "src")), ...walk(path.join(root, "packages/shared"))].filter(
      (f) => /\.(astro|tsx|ts|md)$/.test(f) && !/\.test\./.test(f),
    );
    expect(files.length).toBeGreaterThan(10);
    const hits: string[] = [];
    for (const file of files) {
      fs.readFileSync(file, "utf8")
        .split(/\r?\n/)
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*|<!--)/.test(line)) return; // comments
          const m = TUTEO.exec(line);
          if (m) hits.push(`${path.relative(root, file)}:${i + 1} «${m[0]}»`);
        });
    }
    expect(hits).toEqual([]);
  });
});
