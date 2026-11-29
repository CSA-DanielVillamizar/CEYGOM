// Single source of truth for the PQRSF payload (peticiones, quejas, reclamos, sugerencias, felicitaciones and
// personal-data requests). Used by the React form (client validation) and the Azure Function (authoritative validation).
import { z } from "zod";
import { base64ByteLength, firstBytes, matchesSignature } from "./fiscal";

export const PQRSF_TYPES = ["peticion", "queja", "reclamo", "sugerencia", "felicitacion", "datos"] as const;
export type PqrsfType = (typeof PQRSF_TYPES)[number];

export const PQRSF_TYPE_LABELS: Record<PqrsfType, string> = {
  peticion: "Petición",
  queja: "Queja",
  reclamo: "Reclamo",
  sugerencia: "Sugerencia",
  felicitacion: "Felicitación",
  datos: "Mis datos personales",
};

/** Types that are only acknowledged: no legal response deadline and personal data are optional. */
export const ACK_ONLY_TYPES: readonly PqrsfType[] = ["sugerencia", "felicitacion"];

export const PERSON_KINDS = ["natural", "empresa"] as const;
export const DOC_TYPES = ["CC", "CE", "NIT", "Pasaporte"] as const;
export const RELATIONS = ["Cliente", "Proveedor", "Contratista o instalador", "Otro"] as const;
export const RESPONSE_MEDIUMS = ["correo", "fisico"] as const;

export const RECLAMO_MOTIVOS = [
  "Defecto de fabricación",
  "Daño en transporte o entrega",
  "Medida o especificación diferente",
  "Faltante",
  "Acabado o pintura",
  "Retraso en la entrega",
  "Facturación",
  "Otro",
] as const;
export const RECLAMO_ESPERA = ["Reparación", "Cambio", "Devolución del dinero", "Visita técnica", "Otro"] as const;
export const QUEJA_AREAS = ["Comercial", "Producción", "Entregas", "Facturación", "Otra", "No sé"] as const;
export const PETICION_SOLICITA = ["Información", "Copia de documentos (certificados, facturas, fichas)", "Otra actuación"] as const;
export const DATOS_SOLICITUD = [
  "Consultar qué datos tienen",
  "Actualizar o rectificar",
  "Suprimir mis datos",
  "Revocar la autorización",
  "Otro",
] as const;

// Attachments. The spec allows 5 files of 10 MB; the request also has to fit the 30 MB limit of Static Web Apps
// (Base64 adds a third) and the time the receiver has to store them, so the total is capped as well.
export const ATTACH_MAX_FILES = 5;
export const ATTACH_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACH_MAX_TOTAL_BYTES = 15 * 1024 * 1024;
export const ATTACH_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/heic"] as const;
export const ATTACH_MAX_BASE64_CHARS = 4 * Math.ceil(ATTACH_MAX_BYTES / 3);

const text = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres`);
const optionalText = (max: number) =>
  text(max)
    .optional()
    .transform((v) => (v === "" ? undefined : v));
const digitsOnly = (v: string) => v.replace(/\D/g, "");
const blankToUndefined = <T>(v: T | "" | undefined): T | undefined => (v === "" ? undefined : v);
const optionalIsoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")
  .optional()
  .or(z.literal("").transform(() => undefined));
const oneOf = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.enum(values, { errorMap: () => ({ message }) });

const HEIC_BRANDS = ["heic", "heix", "hevc", "mif1", "msf1", "heim", "heis"];
const hasHeicBrand = (base64: string): boolean => {
  const b = firstBytes(base64, 12);
  if (b.length < 12) return false;
  return String.fromCharCode(...b.slice(4, 8)) === "ftyp" && HEIC_BRANDS.includes(String.fromCharCode(...b.slice(8, 12)));
};

export const AttachmentSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1, "El archivo no tiene nombre")
      .max(120, "El nombre del archivo es muy largo")
      // eslint-disable-next-line no-control-regex
      .regex(/^[^\u0000-\u001f\\/]+$/, "El nombre del archivo no es válido"),
    mimeType: z.enum(ATTACH_MIME_TYPES, { errorMap: () => ({ message: "Formato no permitido: use JPG, PNG, PDF o HEIC" }) }),
    sizeBytes: z.number().int().min(1, "El archivo está vacío").max(ATTACH_MAX_BYTES, "El archivo supera 10 MB"),
    contentBase64: z
      .string()
      .min(4, "El archivo está vacío")
      .max(ATTACH_MAX_BASE64_CHARS, "El archivo supera 10 MB")
      .regex(/^[A-Za-z0-9+/]+={0,2}$/, "El contenido del archivo no es válido"),
  })
  .superRefine((f, ctx) => {
    if (base64ByteLength(f.contentBase64) !== f.sizeBytes) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["sizeBytes"], message: "El tamaño del archivo no coincide con su contenido" });
      return;
    }
    const ok = f.mimeType === "image/heic" ? hasHeicBrand(f.contentBase64) : matchesSignature(f.mimeType, f.contentBase64);
    if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["mimeType"], message: "El contenido no corresponde al formato del archivo" });
  });
export type Attachment = z.infer<typeof AttachmentSchema>;

const DetailSchema = z.object({
  // Reclamo
  motivo: oneOf(RECLAMO_MOTIVOS, "Elija el motivo").optional(),
  facturaPedido: optionalText(60),
  cotizacion: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^COT-\d{4}-[A-Z0-9]{6}$/, "El formato es COT-AAAA-XXXXXX")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  referencia: text(40)
    .toUpperCase()
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  fechaEntrega: optionalIsoDate,
  espera: oneOf(RECLAMO_ESPERA, "Elija qué espera").optional(),
  // Queja
  area: oneOf(QUEJA_AREAS, "Elija el área").optional(),
  fechaHechos: optionalIsoDate,
  // Petición
  solicita: oneOf(PETICION_SOLICITA, "Elija qué solicita").optional(),
  // Mis datos personales
  solicitudDatos: oneOf(DATOS_SOLICITUD, "Elija su solicitud").optional(),
  esRepresentante: z.boolean().optional(),
});
export type PqrsfDetail = z.infer<typeof DetailSchema>;

const PqrsfBase = z.object({
  type: z.enum(PQRSF_TYPES, { errorMap: () => ({ message: "Elija el tipo de solicitud" }) }),
  personKind: z.enum(PERSON_KINDS).optional(),
  name: optionalText(160),
  docType: z
    .enum(DOC_TYPES)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  docNumber: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((v) => blankToUndefined(v ? v.replace(/[^0-9A-Za-z-]/g, "") : v)),
  contactName: optionalText(120),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(160)
    .optional()
    .transform((v) => blankToUndefined(v)),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((v) => blankToUndefined(v ? digitsOnly(v) : v)),
  city: optionalText(80),
  relation: z
    .enum(RELATIONS)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  subject: z.string({ required_error: "Escriba el asunto" }).trim().min(1, "Escriba el asunto").max(120, "Máximo 120 caracteres"),
  description: z
    .string({ required_error: "Cuéntenos un poco más: mínimo 20 caracteres" })
    .trim()
    .min(20, "Cuéntenos un poco más: mínimo 20 caracteres")
    .max(4000, "Máximo 4000 caracteres"),
  responseMedium: z.enum(RESPONSE_MEDIUMS).default("correo"),
  postalAddress: optionalText(200),
  // Sugerencia / Felicitación: personal data are optional unless the person asks for an answer.
  wantsReply: z.boolean().optional(),
  detail: DetailSchema.default({}),
  attachments: z.array(AttachmentSchema).max(ATTACH_MAX_FILES, "Máximo 5 archivos").default([]),
  acceptsDataPolicy: z.boolean().optional(),
  // Anti-spam: honeypot (real users never see it) and how long the person took to fill the form.
  website: z.string().max(0).optional(),
  fillMs: z.number().int().min(0).max(86_400_000).optional(),
});

const issue = (ctx: z.RefinementCtx, path: (string | number)[], message: string) =>
  ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });

export const PqrsfRequestSchema = PqrsfBase.superRefine((r, ctx) => {
  const ackOnly = ACK_ONLY_TYPES.includes(r.type);
  const needsIdentity = !ackOnly || r.wantsReply === true;
  const anyPersonal = Boolean(r.name || r.email || r.phone || r.docNumber || r.contactName);

  if (needsIdentity) {
    if (!r.name) issue(ctx, ["name"], r.personKind === "empresa" ? "Escriba la razón social" : "Escriba su nombre completo");
    if (!r.email) issue(ctx, ["email"], "Escriba un correo válido, por ejemplo nombre@empresa.com");
  }
  // Sugerencia and felicitación that ask for an answer need only the name and the e-mail; the rest need the full identity.
  if (needsIdentity && !ackOnly) {
    if (!r.personKind) issue(ctx, ["personKind"], "Elija si es persona natural o empresa");
    if (!r.docType) issue(ctx, ["docType"], "Elija el tipo de documento");
    if (!r.docNumber) issue(ctx, ["docNumber"], "Escriba el número de documento");
    if (r.personKind === "empresa" && !r.contactName) issue(ctx, ["contactName"], "Escriba el nombre de la persona de contacto");
  }
  if (r.email && !z.string().email().safeParse(r.email).success) {
    issue(ctx, ["email"], "Escriba un correo válido, por ejemplo nombre@empresa.com");
  }
  if (r.phone && (r.phone.length < 7 || r.phone.length > 15)) issue(ctx, ["phone"], "Celular inválido");
  if (r.responseMedium === "fisico" && !r.postalAddress) issue(ctx, ["postalAddress"], "Escriba la dirección para enviar la respuesta");
  if ((needsIdentity || anyPersonal) && r.acceptsDataPolicy !== true) {
    issue(ctx, ["acceptsDataPolicy"], "Debe autorizar el tratamiento de sus datos para radicar la solicitud");
  }

  const d = r.detail;
  if (r.type === "reclamo") {
    if (!d.motivo) issue(ctx, ["detail", "motivo"], "Elija el motivo");
    if (!d.espera) issue(ctx, ["detail", "espera"], "Elija qué espera que hagamos");
  }
  if (r.type === "queja" && !d.area) issue(ctx, ["detail", "area"], "Elija el área o la persona");
  if (r.type === "peticion" && !d.solicita) issue(ctx, ["detail", "solicita"], "Elija qué solicita");
  if (r.type === "datos") {
    if (!d.solicitudDatos) issue(ctx, ["detail", "solicitudDatos"], "Elija su solicitud");
    if (d.esRepresentante && r.attachments.length === 0) {
      issue(ctx, ["attachments"], "Adjunte el documento que acredita su representación");
    }
  }
  const total = r.attachments.reduce((sum, a) => sum + a.sizeBytes, 0);
  if (total > ATTACH_MAX_TOTAL_BYTES) issue(ctx, ["attachments"], "Los adjuntos suman más de 15 MB en total");
});
export type PqrsfRequest = z.infer<typeof PqrsfRequestSchema>;

/** Response deadline in business days, or null for types that are only acknowledged. */
export function pqrsfDeadlineDays(type: PqrsfType, detail: Pick<PqrsfDetail, "solicita" | "solicitudDatos"> = {}): number | null {
  switch (type) {
    case "sugerencia":
    case "felicitacion":
      return null;
    case "queja":
    case "reclamo":
      return 15;
    case "peticion":
      // Ley 1755 de 2015, art. 14: documents and information in 10 days, the rest in 15. [VALIDAR con el abogado]
      return detail.solicita === "Otra actuación" || !detail.solicita ? 15 : 10;
    case "datos":
      // Ley 1581 de 2012: queries 10 business days (art. 14), claims 15 (art. 15). [VALIDAR con el abogado]
      return detail.solicitudDatos === "Consultar qué datos tienen" ? 10 : 15;
  }
}

/** Record sent to the receiver (Apps Script). */
export const PqrsfRecordSchema = z.object({
  kind: z.literal("pqrsf"),
  reference: z.string().regex(/^PQRSF-\d{4}-[A-Z0-9]{6}$/),
  createdAt: z.string().datetime(),
  /** Filing date in Colombia, "YYYY-MM-DD". */
  filedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Deadline in business days and the resulting date; null for suggestions and congratulations. */
  deadlineDays: z.number().int().nullable(),
  dueOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  request: PqrsfBase.omit({ website: true, fillMs: true }),
});
export type PqrsfRecord = z.infer<typeof PqrsfRecordSchema>;

export interface PqrsfResponse {
  reference: string;
  createdAt: string;
  type: PqrsfType;
  deadlineDays: number | null;
  dueOn: string | null;
}
export const PqrsfErrorCodes = ["VALIDATION_ERROR", "FORBIDDEN_ORIGIN", "SERVER_MISCONFIGURED", "RATE_LIMITED", "DELIVERY_FAILED"] as const;
export interface PqrsfErrorBody {
  error: (typeof PqrsfErrorCodes)[number];
  issues?: { path: string; message: string }[];
}
