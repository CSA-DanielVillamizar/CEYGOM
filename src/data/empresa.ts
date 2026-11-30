// Content of /empresa/ that depends on data the client has not delivered yet (specification of the brand team,
// v1, 29/11/2026: everything marked [VALIDAR]).
//
// RULE: a block whose data is missing is NOT shown. There are no placeholder texts and no visible markers: the page asks
// `visibleBlocks()` and renders only what is true. To publish a block, fill its value here (one place, no other file to
// touch) and remove its row from docs/empresa-pendientes.md.
import type { ImageMetadata } from "astro";

/** Sectors the brand team proposes. Only the ones the client confirms go into `confirmedSectors`. */
export const SECTOR_OPTIONS = [
  "Construcción",
  "Contratistas eléctricos",
  "Telecomunicaciones y TI",
  "Industria",
  "Salud",
  "Propiedad horizontal",
] as const;
export type Sector = (typeof SECTOR_OPTIONS)[number];

export interface Certification {
  /** "RETIE", "ICONTEC"... */
  name: string;
  /** Year or version, for example "2024". */
  edition?: string;
  certificateNumber: string;
  body: string;
  /** Products the certificate covers, as written in the certificate. */
  covers: string;
  /** Path of the certificate PDF published on the site, for example "/documentos/retie-2024.pdf". */
  pdf: string;
}

export interface PlantPhoto {
  /** Optimized image (see src/lib/plantPhotos.ts). */
  image: ImageMetadata;
  alt: string;
  /** Caption in Plex Mono, for example "PLEGADO · LÁMINA CR". */
  caption: string;
}

export interface EmpresaPending {
  /** Year of foundation. Enables the "años" figure and `foundingDate` in the structured data. */
  foundingYear?: number | undefined;
  /** Two or three lines of history (origin of the name Ceygom, a milestone). */
  history?: string | undefined;
  /** Real photos of the plant (4 to 6). Without them the whole section is hidden. */
  plantPhotos: PlantPhoto[];
  /** Machine list the client may provide: equipment and capacity. */
  machinery: { equipment: string; capacity: string }[];
  /** Real processes, for step 04 ("Corte, plegado, soldadura, pintura y ensamble..."), as the client confirms them. */
  manufacturingProcesses?: string | undefined;
  /** RETIE certificate. Shown only with ALL its data: number, body, products covered and the PDF. */
  retie?: Certification | undefined;
  /** ICONTEC or others: same rule as RETIE. */
  otherCertifications: Certification[];
  commercialEmail?: string | undefined;
  schedule?: string | undefined;
  /** Current supplier documents (RUT, cámara de comercio, certificación bancaria) with the path of each PDF. */
  supplierDocs: { label: string; href: string }[];
  confirmedSectors: Sector[];
  /** Real photo for the hero. Without it the technical illustration with dimension lines is used. */
  heroPhoto?: { image: ImageMetadata; alt: string } | undefined;
}

/** Everything the client still has to deliver. Empty = hidden. */
export const EMPRESA_PENDING: EmpresaPending = {
  foundingYear: undefined,
  history: undefined,
  plantPhotos: [],
  machinery: [],
  manufacturingProcesses: undefined,
  retie: undefined,
  otherCertifications: [],
  commercialEmail: undefined,
  schedule: undefined,
  supplierDocs: [],
  confirmedSectors: [],
  heroPhoto: undefined,
};

const complete = (c: Certification | undefined): c is Certification =>
  Boolean(c && c.certificateNumber.trim() && c.body.trim() && c.covers.trim() && c.pdf.trim());

export interface VisibleBlocks {
  yearsFigure: boolean;
  history: boolean;
  plant: boolean;
  machinery: boolean;
  manufacturingProcesses: boolean;
  retie: boolean;
  otherCertifications: Certification[];
  commercialEmail: boolean;
  schedule: boolean;
  supplierDocs: boolean;
  sectors: boolean;
  heroPhoto: boolean;
}

/** Which optional blocks have the data they need. A block with partial data is hidden, never half-shown. */
export function visibleBlocks(p: EmpresaPending = EMPRESA_PENDING): VisibleBlocks {
  const year = p.foundingYear;
  return {
    yearsFigure: typeof year === "number" && Number.isInteger(year) && year > 1900 && year <= new Date().getFullYear(),
    history: Boolean(p.history?.trim()),
    plant: p.plantPhotos.length > 0,
    machinery: p.plantPhotos.length > 0 && p.machinery.length > 0,
    manufacturingProcesses: Boolean(p.manufacturingProcesses?.trim()),
    retie: complete(p.retie),
    otherCertifications: p.otherCertifications.filter(complete),
    commercialEmail: Boolean(p.commercialEmail?.trim()),
    schedule: Boolean(p.schedule?.trim()),
    supplierDocs: p.supplierDocs.length > 0,
    sectors: p.confirmedSectors.length > 0,
    heroPhoto: Boolean(p.heroPhoto),
  };
}

/**
 * How a buyer gets the supplier documents: download them when the client delivers the PDFs; otherwise ask for them at the
 * commercial e-mail once it exists, and by phone until then (the phone is already public data).
 */
export function supplierDocsAccess(p: EmpresaPending = EMPRESA_PENDING): "download" | "email" | "phone" {
  if (p.supplierDocs.length > 0) return "download";
  return p.commercialEmail?.trim() ? "email" : "phone";
}

/** Years of activity for the figure, computed from the founding year (never typed by hand). */
export const yearsSince = (year: number, now: Date = new Date()): number => Math.max(0, now.getFullYear() - year);
