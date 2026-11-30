import { describe, expect, it } from "vitest";
import { EMPRESA_PENDING, supplierDocsAccess, visibleBlocks, yearsSince, type Certification, type EmpresaPending } from "./empresa";

const img = { src: "/x.webp", width: 10, height: 10, format: "webp" } as never;
const cert: Certification = { name: "RETIE", edition: "2024", certificateNumber: "N-1", body: "Organismo", covers: "Gabinetes", pdf: "/documentos/retie.pdf" };

describe("visibleBlocks", () => {
  it("with no data from the client every optional block is hidden: nothing is published by default", () => {
    const v = visibleBlocks(EMPRESA_PENDING);
    expect(v).toEqual({
      yearsFigure: false,
      history: false,
      plant: false,
      machinery: false,
      manufacturingProcesses: false,
      retie: false,
      otherCertifications: [],
      commercialEmail: false,
      schedule: false,
      supplierDocs: false,
      sectors: false,
      heroPhoto: false,
    });
  });

  it("the committed data is empty: no certificate, e-mail, photo or founding year is published without its source", () => {
    expect(EMPRESA_PENDING.retie).toBeUndefined();
    expect(EMPRESA_PENDING.foundingYear).toBeUndefined();
    expect(EMPRESA_PENDING.commercialEmail).toBeUndefined();
    expect(EMPRESA_PENDING.plantPhotos).toHaveLength(0);
  });

  it("RETIE and other certifications need number, body, products covered and the PDF", () => {
    const base: EmpresaPending = { ...EMPRESA_PENDING };
    expect(visibleBlocks({ ...base, retie: cert }).retie).toBe(true);
    for (const missing of ["certificateNumber", "body", "covers", "pdf"] as const) {
      expect(visibleBlocks({ ...base, retie: { ...cert, [missing]: "" } }).retie, missing).toBe(false);
    }
    const v = visibleBlocks({ ...base, otherCertifications: [cert, { ...cert, name: "ICONTEC", pdf: "" }] });
    expect(v.otherCertifications.map((c) => c.name)).toEqual(["RETIE"]);
  });

  it("the plant section needs photos; the machine list rides on them", () => {
    const base: EmpresaPending = { ...EMPRESA_PENDING, machinery: [{ equipment: "Plegadora", capacity: "3 m" }] };
    expect(visibleBlocks(base).plant).toBe(false);
    expect(visibleBlocks(base).machinery).toBe(false);
    const withPhotos = { ...base, plantPhotos: [{ image: img, alt: "Plegado", caption: "PLEGADO · LÁMINA CR" }] };
    expect(visibleBlocks(withPhotos).plant).toBe(true);
    expect(visibleBlocks(withPhotos).machinery).toBe(true);
  });

  it("the years figure needs a plausible founding year", () => {
    expect(visibleBlocks({ ...EMPRESA_PENDING, foundingYear: 2008 }).yearsFigure).toBe(true);
    expect(visibleBlocks({ ...EMPRESA_PENDING, foundingYear: 3000 }).yearsFigure).toBe(false);
    expect(visibleBlocks({ ...EMPRESA_PENDING, foundingYear: 1800 }).yearsFigure).toBe(false);
    expect(yearsSince(2008, new Date("2026-12-01"))).toBe(18);
  });

  it("blank strings count as missing", () => {
    const v = visibleBlocks({ ...EMPRESA_PENDING, history: "  ", commercialEmail: " ", schedule: "", manufacturingProcesses: "   " });
    expect(v.history || v.commercialEmail || v.schedule || v.manufacturingProcesses).toBe(false);
  });

  it("documents, sectors and the hero photo appear only when delivered", () => {
    const v = visibleBlocks({ ...EMPRESA_PENDING, supplierDocs: [{ label: "RUT", href: "/documentos/rut.pdf" }], confirmedSectors: ["Industria"], heroPhoto: { image: img, alt: "Planta" } });
    expect(v.supplierDocs && v.sectors && v.heroPhoto).toBe(true);
  });

  it("supplier documents: download when delivered, otherwise ask by e-mail if there is one, and by phone until then", () => {
    expect(supplierDocsAccess(EMPRESA_PENDING)).toBe("phone");
    expect(supplierDocsAccess({ ...EMPRESA_PENDING, commercialEmail: "compras@ejemplo.test" })).toBe("email");
    expect(supplierDocsAccess({ ...EMPRESA_PENDING, commercialEmail: " " })).toBe("phone");
    expect(supplierDocsAccess({ ...EMPRESA_PENDING, supplierDocs: [{ label: "RUT", href: "/rut.pdf" }] })).toBe("download");
  });
});
