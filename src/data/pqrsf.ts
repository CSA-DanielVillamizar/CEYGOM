// Texts and company data of the PQRSF page (/pqrsf/). Source: the brand team's specification (v1, 29/11/2026).
//
// Everything the specification marks [VALIDAR] lives in PQRSF_PENDING and stays OFF until the client and their lawyer
// confirm it: a missing value is left out of the page, never replaced by a guess. To publish an item, fill its value
// here (one place, no other file to touch) and remove the matching row from docs/integraciones/pqrsf.md.
import type { PqrsfType } from "@shared/pqrsf.schema";

export const PQRSF_PENDING = {
  /** Channel mailbox (also for personal-data requests). [VALIDAR que exista] */
  email: undefined as string | undefined, // expected: pqrsf@electrometalicasceygom.com
  /** Opening hours. [VALIDAR] */
  schedule: undefined as string | undefined,
  /** Warranty policy page, to link from claims. [VALIDAR si el cliente la tiene] */
  warrantyUrl: undefined as string | undefined,
  /** "Normalmente respondemos en menos tiempo" is shown only if the client commits to an internal deadline. [VALIDAR] */
  fasterThanLegal: false,
};

export const PQRSF_COMPANY = {
  legalName: "Electro Metálicas Ceygom S.A.S.",
  nit: "900.456.873-5",
  phoneLabel: "(604) 444 6733",
  phoneHref: "tel:+576044446733",
  address: "Calle 28 nro 57-13, Unidad Industrial de Belén, Medellín", // same wording as the footer, /contacto/ and the e-mails
};

export interface TypeCard {
  id: PqrsfType;
  label: string;
  text: string;
  /** Deadline shown on the card. */
  term: string;
  /** Lucide icon path data (stroke 1.5), see manual 05.3. */
  icon: string[];
}

export const TYPE_CARDS: TypeCard[] = [
  {
    id: "peticion",
    label: "Petición",
    text: "Solicite información, documentos o una actuación de nuestra parte.",
    term: "15 días hábiles (10 si pide documentos o información)",
    icon: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"],
  },
  {
    id: "queja",
    label: "Queja",
    text: "Manifieste su inconformidad con la atención o el servicio de una persona o área.",
    term: "15 días hábiles",
    icon: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M16 16s-1.5-2-4-2-4 2-4 2", "M9 9h.01", "M15 9h.01"],
  },
  {
    id: "reclamo",
    label: "Reclamo",
    text: "Informe un problema con un producto o un pedido: defecto, daño, medida, faltante o entrega.",
    term: "15 días hábiles",
    icon: ["M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14", "m7.5 4.27 9 5.15", "m3.3 7 8.7 5 8.7-5", "M12 22V12", "m17 17 5 5", "m22 17-5 5"],
  },
  {
    id: "sugerencia",
    label: "Sugerencia",
    text: "Proponga una mejora para nuestros productos, servicios o procesos.",
    term: "Acuse de recibo",
    icon: ["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5", "M9 18h6", "M10 22h4"],
  },
  {
    id: "felicitacion",
    label: "Felicitación",
    text: "Reconozca el buen trabajo de una persona o un área.",
    term: "Acuse de recibo",
    icon: ["m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526", "M12 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12z"],
  },
  {
    id: "datos",
    label: "Mis datos personales",
    text: "Consulte, actualice, rectifique o pida suprimir sus datos, o revoque su autorización.",
    term: "Consulta: 10 días hábiles · Reclamo: 15 días hábiles",
    icon: ["M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z", "m9 12 2 2 4-4"],
  },
];

export interface Faq {
  q: string;
  a: string;
}

export const faqs = (): Faq[] => [
  {
    q: "¿Cuál es la diferencia entre una queja y un reclamo?",
    a: "La queja es sobre la atención o el comportamiento de una persona o área; el reclamo es sobre un producto o un pedido que no cumplió lo acordado.",
  },
  {
    q: "¿Puedo radicar sin dar mis datos?",
    a: "Solo las sugerencias y felicitaciones. Las demás requieren sus datos para poder responderle.",
  },
  {
    q: "¿Qué necesito para un reclamo por producto?",
    a: "El número de factura o de pedido, la referencia del producto y, si es posible, fotos del problema.",
  },
  {
    q: "¿Cómo consulto el estado de mi solicitud?",
    a: `Responda el correo de confirmación citando su número de radicado${PQRSF_PENDING.email ? `, o escriba a ${PQRSF_PENDING.email}` : ""}.`,
  },
  {
    q: "¿Esto sirve para garantías?",
    a: "Sí, radíquela como Reclamo.",
  },
];

/** Authorization text of the form. The mailbox sentence appears only once the channel address is confirmed. */
export const consentText = (): string =>
  `Autorizo a ${PQRSF_COMPANY.legalName} (NIT ${PQRSF_COMPANY.nit}) a tratar mis datos personales para radicar, gestionar y responder esta solicitud, conforme a su política de tratamiento de datos personales. Puedo conocer, actualizar, rectificar y suprimir mis datos, y revocar esta autorización, ${PQRSF_PENDING.email ? `escribiendo a ${PQRSF_PENDING.email}` : "a través de los canales de contacto de la empresa publicados en esta página"}.`;

/** How to reach the company when the form cannot be used (error messages). */
export const fallbackContact = (): string =>
  PQRSF_PENDING.email ? `escribirnos a ${PQRSF_PENDING.email}` : `llamarnos al ${PQRSF_COMPANY.phoneLabel}`;
