import { describe, expect, it } from "vitest";
import { AttachmentSchema, PqrsfRequestSchema, pqrsfDeadlineDays } from "./pqrsf.schema";

const person = { personKind: "natural", name: "Ana Pérez", docType: "CC", docNumber: "1.234.567", email: "Ana@Correo.com", acceptsDataPolicy: true };
const base = { subject: "Pedido incompleto", description: "Llegaron 8 canaletas y el pedido era de 10 unidades." };
const pdfBytes = Buffer.from("%PDF-1.4 hola");
const pdf = pdfBytes.toString("base64");
const pdfFile = { fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: pdfBytes.length, contentBase64: pdf };

describe("PqrsfRequestSchema", () => {
  it("accepts a complete reclamo and normalizes the data", () => {
    const r = PqrsfRequestSchema.parse({ type: "reclamo", ...person, ...base, detail: { motivo: "Faltante", espera: "Cambio" } });
    expect(r.email).toBe("ana@correo.com");
    expect(r.docNumber).toBe("1234567");
    expect(r.responseMedium).toBe("correo");
    const upper = PqrsfRequestSchema.parse({ type: "reclamo", ...person, ...base, detail: { motivo: "Faltante", espera: "Cambio", referencia: "cn0801" } });
    expect(upper.detail.referencia).toBe("CN0801");
    expect(r.attachments).toEqual([]);
  });
  it("requires identity and authorization for a reclamo", () => {
    const r = PqrsfRequestSchema.safeParse({ type: "reclamo", ...base, detail: { motivo: "Faltante", espera: "Cambio" } });
    expect(r.success).toBe(false);
    const paths = r.success ? [] : r.error.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["personKind", "name", "email", "docType", "docNumber", "acceptsDataPolicy"]));
  });
  it("lets a sugerencia go without personal data", () => {
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", ...base }).success).toBe(true);
    expect(PqrsfRequestSchema.safeParse({ type: "felicitacion", ...base }).success).toBe(true);
  });
  it("asks for identity when a sugerencia wants an answer", () => {
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", wantsReply: true, ...base }).success).toBe(false);
  });
  it("asks for the authorization when any personal data is given", () => {
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", email: "a@b.co", ...base }).success).toBe(false);
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", email: "a@b.co", acceptsDataPolicy: true, ...base }).success).toBe(true);
  });
  it("requires the contact person for a company", () => {
    expect(PqrsfRequestSchema.safeParse({ type: "queja", ...person, personKind: "empresa", ...base, detail: { area: "Comercial" } }).success).toBe(false);
  });
  it("enforces the description and subject limits", () => {
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", subject: "x", description: "corto" }).success).toBe(false);
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", subject: "x".repeat(121), description: base.description }).success).toBe(false);
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", subject: "x", description: "y".repeat(4001) }).success).toBe(false);
  });
  it("requires the postal address when the answer goes by mail", () => {
    expect(PqrsfRequestSchema.safeParse({ type: "queja", ...person, ...base, detail: { area: "Entregas" }, responseMedium: "fisico" }).success).toBe(false);
  });
  it("requires the proof for a representative in a data request", () => {
    const body = { type: "datos", ...person, ...base, detail: { solicitudDatos: "Suprimir mis datos", esRepresentante: true } };
    expect(PqrsfRequestSchema.safeParse(body).success).toBe(false);
    expect(PqrsfRequestSchema.safeParse({ ...body, attachments: [pdfFile] }).success).toBe(true);
  });
  it("limits the number of attachments", () => {
    expect(PqrsfRequestSchema.safeParse({ type: "sugerencia", ...base, attachments: Array(6).fill(pdfFile) }).success).toBe(false);
  });
});

describe("AttachmentSchema", () => {
  it("checks the signature against the declared type", () => {
    expect(AttachmentSchema.safeParse({ fileName: "f.png", mimeType: "image/png", sizeBytes: pdfBytes.length, contentBase64: pdf }).success).toBe(false);
  });
  it("accepts HEIC by its ftyp box", () => {
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(16)]);
    expect(AttachmentSchema.safeParse({ fileName: "IMG.HEIC", mimeType: "image/heic", sizeBytes: heic.length, contentBase64: heic.toString("base64") }).success).toBe(true);
  });
  it("rejects a size that does not match the content", () => {
    expect(AttachmentSchema.safeParse({ ...pdfFile, sizeBytes: 99 }).success).toBe(false);
  });
});

describe("pqrsfDeadlineDays", () => {
  it("follows the spec", () => {
    expect(pqrsfDeadlineDays("queja")).toBe(15);
    expect(pqrsfDeadlineDays("reclamo")).toBe(15);
    expect(pqrsfDeadlineDays("sugerencia")).toBeNull();
    expect(pqrsfDeadlineDays("felicitacion")).toBeNull();
    expect(pqrsfDeadlineDays("peticion", { solicita: "Copia de documentos (certificados, facturas, fichas)" })).toBe(10);
    expect(pqrsfDeadlineDays("peticion", { solicita: "Información" })).toBe(10);
    expect(pqrsfDeadlineDays("peticion", { solicita: "Otra actuación" })).toBe(15);
    expect(pqrsfDeadlineDays("datos", { solicitudDatos: "Consultar qué datos tienen" })).toBe(10);
    expect(pqrsfDeadlineDays("datos", { solicitudDatos: "Suprimir mis datos" })).toBe(15);
  });
});
