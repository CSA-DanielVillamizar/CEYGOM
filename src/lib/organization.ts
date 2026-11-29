// schema.org data about the company, shared by the home page and /empresa/ so both describe the same entity (same @id)
// with the same facts. Only facts already published on the site; anything unconfirmed is left out, never guessed.
import { LEGAL } from "../data/legal";

export interface OrganizationOptions {
  siteUrl: string;
  description: string;
  logoUrl: string;
  /** Year the company was founded, only once the client confirms it. */
  foundingYear?: number | undefined;
}

export function organizationJsonLd({ siteUrl, description, logoUrl, foundingYear }: OrganizationOptions): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "Organization"],
    "@id": new URL("/#empresa", siteUrl).toString(),
    name: LEGAL.tradeName,
    ...(LEGAL.legalName ? { legalName: LEGAL.legalName } : {}),
    ...(LEGAL.nit ? { taxID: LEGAL.nit } : {}),
    url: new URL("/", siteUrl).toString(),
    description,
    logo: logoUrl,
    image: logoUrl,
    telephone: "+57 604 444 6733",
    ...(foundingYear ? { foundingDate: String(foundingYear) } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: "Calle 28 nro 57-13, Unidad Industrial de Belén",
      addressLocality: "Medellín",
      addressRegion: "Antioquia",
      addressCountry: "CO",
    },
    hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Calle 28 #57-13, Unidad Industrial de Belén, Medellín")}`,
  };
}
