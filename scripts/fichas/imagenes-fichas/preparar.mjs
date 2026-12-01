// Prepares the product images of the technical sheets from the brand team's delivery (entrega/imagenes-fichas/transparentes):
// transparent PNG, trimmed to the product so that it fills the image box of the sheet, losslessly recompressed.
//
//   node scripts/fichas/imagenes-fichas/preparar.mjs <carpeta-con-los-png>
//
// The file name is the product slug. The photos of products that have a real photo come from src/assets/recortes (same delivery).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const out = path.dirname(fileURLToPath(import.meta.url));
const input = process.argv[2];
if (!input) throw new Error("Usage: node preparar.mjs <folder with the transparent PNG files>");

let before = 0, after = 0;
for (const file of fs.readdirSync(input).filter((f) => f.endsWith(".png"))) {
  const src = path.join(input, file);
  before += fs.statSync(src).size;
  const buf = await sharp(src).trim({ threshold: 2 }).png({ compressionLevel: 9, effort: 10 }).toBuffer();
  fs.writeFileSync(path.join(out, file), buf);
  after += buf.length;
}
console.log(`${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
