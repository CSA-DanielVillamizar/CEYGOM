import { beforeEach, describe, expect, it } from "vitest";
import { HttpRequest, InvocationContext } from "@azure/functions";
import { readFileSync } from "node:fs";
import { handlePqrsf, resetRateLimit } from "./handler";
import { postPqrsf } from "./webhook";
import { createSimulatedScript, type SimulatedScript } from "./appsscript-sim";
import { colombianHolidays } from "../../packages/shared/pqrsf-dates";

const WEBHOOK = "https://script.example/exec?token=tok-123";
const props = {
  WEBHOOK_TOKEN: "tok-123",
  RUT_FOLDER_ID: "FOLDER",
  NOTIFY_EMAIL: "ventas@ceygom.test",
  PQRSF_NOTIFY_EMAIL: "responsable@ceygom.test",
  PQRSF_CC_EMAIL: "gerencia@ceygom.test",
  SITE_URL: "https://sitio.example",
};
// Friday 4 December 2026, 10:00 in Colombia.
const NOW = new Date("2026-12-04T15:00:00Z");

let script: SimulatedScript;

/** Files through the real Azure Function handler; the receiver is the real Apps Script code on in-memory services. */
async function file(body: unknown, now = NOW) {
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const token = new URL(url).searchParams.get("token") ?? undefined;
    return new Response(JSON.stringify(script.post(JSON.parse(String(init.body)), token)), { status: 200 });
  }) as unknown as typeof fetch;
  const req = new HttpRequest({ method: "POST", url: "http://localhost/api/pqrsf", headers: { "content-type": "application/json" }, body: { string: JSON.stringify(body) } });
  return handlePqrsf(req, new InvocationContext(), {
    env: { LEADS_WEBHOOK_URL: WEBHOOK },
    postPqrsf: (url, record, secret) => postPqrsf(url, record, secret, fetchImpl),
    now: () => now,
    allow: () => true,
  });
}

const person = { personKind: "natural", name: "Ana Pérez", docType: "CC", docNumber: "1234567", email: "ana@ejemplo.com", phone: "300 123 4567", city: "Medellín", relation: "Cliente", acceptsDataPolicy: true };
const reclamo = {
  type: "reclamo",
  ...person,
  subject: "Pedido incompleto",
  description: "Llegaron 8 canaletas y el pedido era de 10 unidades.",
  detail: { motivo: "Faltante", facturaPedido: "FV-1021", cotizacion: "COT-2026-ABC234", referencia: "CN0801", espera: "Cambio" },
  fillMs: 60_000,
};
const pdfBytes = Buffer.from("%PDF-1.4 evidencia");
const attachment = { fileName: "factura 1021.pdf", mimeType: "application/pdf", sizeBytes: pdfBytes.length, contentBase64: pdfBytes.toString("base64") };

beforeEach(() => {
  resetRateLimit();
  script = createSimulatedScript({ now: NOW, properties: { ...props } });
});

describe("a complete filing through the real receiver code", () => {
  it("stores the row, saves the attachment in a private folder, and sends both e-mails", async () => {
    const res = await file({ ...reclamo, attachments: [attachment] });
    expect(res.status).toBe(200);
    const out = res.jsonBody as { reference: string; dueOn: string; deadlineDays: number };
    expect(out.reference).toMatch(/^PQRSF-2026-[A-Z0-9]{6}$/);
    expect(out.dueOn).toBe("2026-12-29");

    // sheet
    const [row] = script.table();
    expect(row).toMatchObject({
      Radicado: out.reference,
      "Fecha radicación": "2026-12-04 10:00",
      Tipo: "Reclamo",
      "Subtipo / motivo": "Faltante",
      Persona: "Persona natural",
      Nombre: "Ana Pérez",
      Documento: "CC 1234567",
      Correo: "ana@ejemplo.com",
      Celular: "3001234567",
      Asunto: "Pedido incompleto",
      "N.º factura / pedido": "FV-1021",
      "N.º cotización": "COT-2026-ABC234",
      Referencia: "CN0801",
      "Fecha vencimiento": "2026-12-29",
      Estado: "Radicada",
      "Autorización de datos": "Sí, 2026-12-04 10:00",
    });
    expect(row!["Días hábiles para vencer (automático)"]).toBe(15);

    // private folder: <RUT_FOLDER_ID>/PQRSF/2026/<radicado>/
    expect(script.files).toHaveLength(1);
    expect(script.files[0]).toMatchObject({ path: `/FOLDER/PQRSF/2026/${out.reference}`, mimeType: "application/pdf", bytes: pdfBytes.length });
    expect(script.files[0]!.name).toBe(`${out.reference}-1-factura 1021.pdf`);
    expect(row!["Adjuntos (enlace)"]).toBe(script.files[0]!.url);

    // e-mails: internal first, then the acknowledgement
    expect(script.mails).toHaveLength(2);
    const [internal, ack] = script.mails;
    expect(internal).toMatchObject({ to: "responsable@ceygom.test", cc: "gerencia@ceygom.test", replyTo: "ana@ejemplo.com" });
    expect(internal!.subject).toBe(`[PQRSF][RECLAMO] ${out.reference} · vence 2026-12-29 · Pedido incompleto`);
    expect(internal!.body).toContain("Llegaron 8 canaletas");
    expect(internal!.body).toContain("https://docs.google.com/spreadsheets/d/SIM#gid=7&range=A2");
    expect(ack).toMatchObject({ to: "ana@ejemplo.com", replyTo: "ventas@ceygom.test", name: "Electro Metálicas Ceygom" });
    expect(ack!.subject).toBe(`Radicado ${out.reference} · Recibimos su reclamo`);
    expect(ack!.body).toContain("Hola, Ana Pérez:");
    expect(ack!.body).toContain(`Recibimos su reclamo el 4 de diciembre de 2026 a las 10:00 con el radicado ${out.reference}.`);
    expect(ack!.body).toContain("Fecha máxima de respuesta: 29 de diciembre de 2026 (15 días hábiles)");
    expect(ack!.body).toContain("responda este correo sin cambiar el asunto");
    expect(ack!.htmlBody).toContain("https://sitio.example/brand/logo-horizontal.png");
    // the acknowledgement never carries the attachment link or the document number
    expect(ack!.body + ack!.htmlBody).not.toContain("drive.google.com");
    expect(ack!.body).not.toContain("1234567");
  });

  it("answers the same answer for a repeated delivery and stores it once", async () => {
    const out = await file(reclamo);
    const record = JSON.parse(JSON.stringify({ ...(out.jsonBody as object) }));
    expect(script.rows).toHaveLength(2); // header + one filing
    // Same reference delivered again by the function's retry: ignored.
    const again = script.post({ kind: "pqrsf", reference: record.reference, createdAt: NOW.toISOString(), filedOn: "2026-12-04", deadlineDays: 15, dueOn: "2026-12-29", request: { ...reclamo, attachments: [], responseMedium: "correo", detail: {} } });
    expect(again).toMatchObject({ ok: true, duplicate: true });
    expect(script.rows).toHaveLength(2);
  });

  it("rejects a request with the wrong token", () => {
    expect(script.post({ kind: "pqrsf" }, "otro")).toMatchObject({ ok: false, error: "unauthorized" });
  });

  it("a sugerencia without data is stored and nobody is e-mailed back", async () => {
    const res = await file({ type: "sugerencia", subject: "Más colores", description: "Podrían ofrecer más colores de pintura.", fillMs: 20_000 });
    expect(res.status).toBe(200);
    const [row] = script.table();
    expect(row).toMatchObject({ Tipo: "Sugerencia", Nombre: "", "Fecha vencimiento": "", "Autorización de datos": "No aplica (sin datos personales)" });
    expect(script.mails).toHaveLength(1); // internal only
    expect(script.mails[0]!.subject).toContain("sin vencimiento");
    expect(script.mails[0]!.cc).toBeUndefined(); // gerencia is copied on quejas and reclamos only
  });

  it("a felicitación with data gets the thank-you message and no deadline", async () => {
    await file({ type: "felicitacion", wantsReply: true, ...person, subject: "Excelente atención", description: "Quiero felicitar a quien nos atendió en entregas.", fillMs: 20_000 });
    const ack = script.mails.find((m) => m.to === "ana@ejemplo.com")!;
    expect(ack.subject).toContain("Recibimos su felicitación");
    expect(ack.body).toContain("Gracias por su felicitación. La compartimos con el equipo.");
    expect(ack.body).not.toContain("Fecha máxima");
  });

  it("a data request counts 10 business days for a query and 15 for a claim", async () => {
    const q = await file({ type: "datos", ...person, subject: "Qué datos tienen", description: "Quiero saber qué datos personales míos tienen registrados.", detail: { solicitudDatos: "Consultar qué datos tienen" }, fillMs: 30_000 });
    expect((q.jsonBody as { deadlineDays: number }).deadlineDays).toBe(10);
    const c = await file({ type: "datos", ...person, subject: "Supriman mis datos", description: "Pido que eliminen mis datos personales de sus bases.", detail: { solicitudDatos: "Suprimir mis datos" }, fillMs: 30_000 });
    expect((c.jsonBody as { deadlineDays: number }).deadlineDays).toBe(15);
  });

  it("a Friday before a long weekend: the deadline skips the holiday Monday", async () => {
    // Friday 13 Nov 2026, Monday 16 Nov is a holiday
    const res = await file({ ...reclamo, type: "peticion", detail: { solicita: "Copia de documentos (certificados, facturas, fichas)" } }, new Date("2026-11-13T15:00:00Z"));
    expect((res.jsonBody as { dueOn: string }).dueOn).toBe("2026-11-30"); // 10 business days: 17,18,19,20,23,24,25,26,27,30
  });

  it("escapes what the person typed in the HTML e-mail", async () => {
    await file({ ...reclamo, name: "<b>Ana</b> & Co", subject: "<script>alert(1)</script> pedido" });
    const ack = script.mails.find((m) => m.to === "ana@ejemplo.com")!;
    expect(ack.htmlBody).not.toContain("<script>");
    expect(ack.htmlBody).toContain("&lt;b&gt;Ana&lt;/b&gt; &amp; Co");
  });

  it("keeps the filing when the e-mail quota is exhausted", async () => {
    script.setQuota(0);
    const res = await file(reclamo);
    expect(res.status).toBe(200);
    expect(script.mails).toHaveLength(0);
    expect(script.rows).toHaveLength(2);
  });

  it("tells the function when the daily limit of filings is reached: nothing is accepted silently", async () => {
    script.props.set("MAX_PQRSF_PER_DAY", "1");
    expect((await file(reclamo)).status).toBe(200);
    const second = await file(reclamo);
    expect(second.status).toBe(502);
    expect(script.rows).toHaveLength(2);
  });

  it("stores the filing without files when the daily file limit is reached, and says so", async () => {
    script.props.set("MAX_PQRSF_FILES_PER_DAY", "1");
    const res = await file({ ...reclamo, attachments: [attachment, { ...attachment, fileName: "otra.pdf" }] });
    expect(res.status).toBe(200);
    expect(script.files).toHaveLength(0);
    expect(script.table()[0]!["Adjuntos (enlace)"]).toContain("NO GUARDADO");
    expect(script.mails.find((m) => m.to === "ana@ejemplo.com")!.body).toContain("No pudimos guardar sus adjuntos");
  });
});

describe("daily alert of deadlines", () => {
  it("updates the business days left, alerts the soon-due and overdue, and skips closed ones", async () => {
    await file(reclamo); // due 2026-12-29
    await file({ ...reclamo, subject: "Otro reclamo distinto" }); // due 2026-12-29
    const sent = script.mails.length;
    // simulated date: 3 business days before the deadline (Dec 23: 24, 28, 29)
    expect(script.call("pqrsfDailyAlert", "2026-12-23")).toMatchObject({ sent: true, soon: 2, overdue: 0 });
    expect(script.mails.at(-1)!.to).toBe("responsable@ceygom.test");
    expect(script.mails.at(-1)!.subject).toBe("[PQRSF] 2 por vencer · 2026-12-23");
    expect(script.table()[0]!["Días hábiles para vencer (automático)"]).toBe(3);

    // a week later they are overdue
    expect(script.call("pqrsfDailyAlert", "2027-01-05")).toMatchObject({ sent: true, overdue: 2 });
    expect(script.mails.at(-1)!.body).toContain("VENCIDAS (2)");

    // closing one removes it from the alert
    script.rows[1]![17] = "Cerrada"; // column R: Estado
    expect(script.call("pqrsfDailyAlert", "2027-01-05")).toMatchObject({ overdue: 1 });
    expect(script.mails.length).toBeGreaterThan(sent);
  });

  it("sends nothing when no filing is near its deadline", async () => {
    await file(reclamo);
    expect(script.call("pqrsfDailyAlert", "2026-12-05")).toMatchObject({ sent: false, soon: 0, overdue: 0 });
  });

  it("installs the daily trigger", () => {
    script.call("installPqrsfTrigger");
    expect(script.triggers).toEqual(["pqrsfDailyAlert"]);
  });
});

describe("holiday calendar parity", () => {
  it("the Apps Script holidays equal the web ones for 2026-2030", () => {
    for (const year of [2026, 2027, 2028, 2029, 2030]) {
      const fromScript = Object.keys(script.call("colombianHolidays_", year) as object).sort();
      expect(fromScript).toEqual(colombianHolidays(year));
    }
  });
  it("the Apps Script business-day count matches the web one", () => {
    expect(script.call("businessDaysUntil_", "2026-11-13", "2026-11-17")).toBe(1);
    expect(script.call("businessDaysUntil_", "2026-12-07", "2026-12-04")).toBe(-1);
  });
});

describe("the script sources", () => {
  it("keep the quote receiver delegating PQRSF to the new file", () => {
    const leads = readFileSync(new URL("../../docs/integraciones/apps-script-leads.gs", import.meta.url), "utf8");
    expect(leads).toContain("handlePqrsf_(lead)");
  });
});
