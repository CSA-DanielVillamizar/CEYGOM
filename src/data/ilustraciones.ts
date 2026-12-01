import type { Family } from "../components/FamilyIllustration.astro";

// Which line drawing stands in for a product that has no photo of its own. By line, except the multitomas (they sit in
// "Racks y comunicaciones" but look nothing like a rack) and everything else in that line, which is rack hardware.
export function familyOf(product: { slug: string; category: string }): Family {
  if (product.slug.startsWith("multitoma")) return "multitoma";
  switch (product.category) {
    case "bandejas-portacables":
      return "bandeja";
    case "canaletas":
      return "canaleta";
    case "soportes":
      return "soporte";
    case "racks-comunicaciones":
      return "rack";
    default:
      return "gabinete"; // línea eléctrica y a medida
  }
}
