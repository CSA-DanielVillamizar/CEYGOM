import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpRequest, InvocationContext } from "@azure/functions";
import { allowFiling, handlePqrsf, resetRateLimit, type Deps } from "./handler";
import { postPqrsf, pqrsfTimeoutMs } from "./webhook";
import type { PqrsfRecord } from "../../packages/shared/pqrsf.schema";

const person = { personKind: "natural", name: "Ana Pérez", docType: "CC", docNumber: "1234567", email: "ana@ejemplo.com", acceptsDataPolicy: true };
const reclamo = {
  type: "reclamo",
  ...person,
  subject: "Pedido incompleto",
  description: "Llegaron 8 canaletas y el pedido era de 10 unidades.",
  detail: { motivo: "Faltante", espera: "Cambio" },
  fillMs: 45_000,
};
const baseEnv = { LEADS_WEBHOOK_URL: "https://hooks.example/pqrsf?token=x" };
// Friday 4 December 2026, 10:00 in Colombia.
const NOW = new Date("2026-12-04T15:00:00Z");

const call = (body: unknown, deps: Partial<Deps> = {}, headers: Record<string, string> = {}) => {
  const req = new HttpRequest({
    method: "POST",
    url: "http://localhost/api/pqrsf",
    headers: { "content-type": "application/json", ...headers },
    body: { string: typeof body === "string" ? body : JSON.stringify(body) },
  });
  return handlePqrsf(req, new InvocationContext(), {
    env: baseEnv,
    postPqrsf: vi.fn().mockResolvedValue({ stored: true, attachmentsSaved: true }),
    now: () => NOW,
    allow: () => true,
    ...deps,
  });
};

beforeEach(() => resetRateLimit());

describe("POST /api/pqrsf", () => {
  it("files a reclamo: reference, deadline in business days and one delivery to the receiver", async () => {
    const post = vi.fn().mockResolvedValue({ stored: true, attachmentsSaved: true });
    const res = await call(reclamo, { postPqrsf: post });
    expect(res.status).toBe(200);
    const body = res.jsonBody as { reference: string; type: string; deadlineDays: number; dueOn: string };
    expect(body.reference).toMatch(/^PQRSF-2026-[A-Z0-9]{6}$/);
    expect(body.type).toBe("reclamo");
    expect(body.deadlineDays).toBe(15);
    // 15 business days after Friday 4 Dec 2026, skipping the holidays of 8 and 25 December: Tuesday 29 Dec
    expect(body.dueOn).toBe("2026-12-29");
    expect(post).toHaveBeenCalledTimes(1);
    const record = post.mock.calls[0]![1] as PqrsfRecord;
    expect(record.kind).toBe("pqrsf");
    expect(record.filedOn).toBe("2026-12-04");
    expect(record.request.email).toBe("ana@ejemplo.com");
    expect(record.request).not.toHaveProperty("fillMs");
  });

  it("uses the Colombian date, not the UTC one, when filed late at night", async () => {
    const post = vi.fn().mockResolvedValue({ stored: true, attachmentsSaved: true });
    // 2026-12-05 02:00 UTC is still Friday 4 December at 21:00 in Colombia
    await call(reclamo, { postPqrsf: post, now: () => new Date("2026-12-05T02:00:00Z") });
    expect((post.mock.calls[0]![1] as PqrsfRecord).filedOn).toBe("2026-12-04");
  });

  it("a sugerencia has no deadline", async () => {
    const res = await call({ type: "sugerencia", subject: "Más colores", description: "Podrían ofrecer más colores de pintura.", fillMs: 30_000 });
    expect(res.status).toBe(200);
    const body = res.jsonBody as { deadlineDays: number | null; dueOn: string | null };
    expect(body.deadlineDays).toBeNull();
    expect(body.dueOn).toBeNull();
  });

  it("400 on invalid data, with the failing paths, and nothing is delivered", async () => {
    const post = vi.fn();
    const res = await call({ ...reclamo, email: "no-es-correo" }, { postPqrsf: post });
    expect(res.status).toBe(400);
    const body = res.jsonBody as { error: string; issues: { path: string }[] };
    expect(body.error).toBe("VALIDATION_ERROR");
    expect(body.issues.map((i) => i.path)).toContain("email");
    expect(post).not.toHaveBeenCalled();
  });

  it("answers 502 when the receiver does not store it: a filing is never accepted silently", async () => {
    const res = await call(reclamo, { postPqrsf: vi.fn().mockRejectedValue(new Error("Receiver responded 500")) });
    expect(res.status).toBe(502);
    expect((res.jsonBody as { error: string }).error).toBe("DELIVERY_FAILED");
  });

  it("500 when the receiver is not configured or is not https", async () => {
    expect((await call(reclamo, { env: {} })).status).toBe(500);
    expect((await call(reclamo, { env: { LEADS_WEBHOOK_URL: "http://hooks.example/x" } })).status).toBe(500);
  });

  it("honeypot and instant fills look like a success and store nothing", async () => {
    const post = vi.fn();
    const a = await call({ ...reclamo, website: "http://spam" }, { postPqrsf: post });
    const b = await call({ ...reclamo, fillMs: 500 }, { postPqrsf: post });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(post).not.toHaveBeenCalled();
  });

  it("403 when the origin does not match ALLOWED_ORIGIN", async () => {
    const env = { ...baseEnv, ALLOWED_ORIGIN: "https://electrometalicasceygom.com" };
    expect((await call(reclamo, { env }, { origin: "https://otro.example" })).status).toBe(403);
    expect((await call(reclamo, { env }, { origin: "https://electrometalicasceygom.com" })).status).toBe(200);
  });

  it("accepts every origin listed in ALLOWED_ORIGIN (Azure address, domain and www) and fails loudly on a bad setting", async () => {
    const env = { ...baseEnv, ALLOWED_ORIGIN: "https://thankful-sky-016632b10.1.azurestaticapps.net,https://electrometalicasceygom.com,https://www.electrometalicasceygom.com" };
    for (const origin of ["https://thankful-sky-016632b10.1.azurestaticapps.net", "https://electrometalicasceygom.com", "https://www.electrometalicasceygom.com"]) {
      expect((await call(reclamo, { env }, { origin })).status, origin).toBe(200);
    }
    expect((await call(reclamo, { env }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await call(reclamo, { env: { ...baseEnv, ALLOWED_ORIGIN: "electrometalicasceygom.com" } }, { origin: "https://electrometalicasceygom.com" })).status).toBe(500);
  });

  it("429 once the client passes 5 filings in an hour", async () => {
    const results: number[] = [];
    for (let i = 0; i < 6; i++) results.push((await call(reclamo, { allow: allowFiling }, { "x-forwarded-for": "203.0.113.9:5555" })).status);
    expect(results).toEqual([200, 200, 200, 200, 200, 429]);
    // another client is not affected
    expect((await call(reclamo, { allow: allowFiling }, { "x-forwarded-for": "203.0.113.10" })).status).toBe(200);
  });

  it("rate limit window expires after an hour", () => {
    for (let i = 0; i < 5; i++) expect(allowFiling("a", NOW)).toBe(true);
    expect(allowFiling("a", NOW)).toBe(false);
    expect(allowFiling("a", new Date(NOW.getTime() + 3_700_000))).toBe(true);
  });

  it("rejects a body that is not JSON", async () => {
    expect((await call("{no")).status).toBe(400);
  });
});

describe("postPqrsf", () => {
  const record = { kind: "pqrsf", request: { attachments: [] } } as unknown as PqrsfRecord;
  const answer = (body: unknown, status = 200) => vi.fn().mockResolvedValue(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

  it("signs the body when there is a secret", async () => {
    const f = answer({ ok: true });
    await postPqrsf("https://x.example/h", record, "secret", f);
    const headers = (f.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(headers["x-ceygom-signature"]).toMatch(/^sha256=[0-9a-f]{64}$/);
  });
  it("resolves only on { ok: true }", async () => {
    await expect(postPqrsf("https://x.example/h", record, undefined, answer({ ok: true }))).resolves.toEqual({ stored: true, attachmentsSaved: true });
    await expect(postPqrsf("https://x.example/h", record, undefined, answer({ ok: true, attachmentsSaved: false }))).resolves.toMatchObject({ attachmentsSaved: false });
  });
  it("throws on rejection, non-JSON answers and HTTP errors", async () => {
    await expect(postPqrsf("https://x.example/h", record, undefined, answer({ ok: false, error: "unauthorized" }))).rejects.toThrow("rejected the filing: unauthorized");
    await expect(postPqrsf("https://x.example/h", record, undefined, answer("Accepted"))).rejects.toThrow("not JSON");
    await expect(postPqrsf("https://x.example/h", record, undefined, answer({}, 500))).rejects.toThrow("responded 500");
  });
  it("gives more time when there are attachments", () => {
    expect(pqrsfTimeoutMs({ request: { attachments: [{}] } } as unknown as PqrsfRecord)).toBeGreaterThan(pqrsfTimeoutMs(record));
  });
});
