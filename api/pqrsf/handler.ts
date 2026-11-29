import type { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  ATTACH_MAX_BASE64_CHARS,
  ATTACH_MAX_FILES,
  PqrsfRequestSchema,
  pqrsfDeadlineDays,
  type PqrsfErrorBody,
  type PqrsfRecord,
  type PqrsfResponse,
} from "../../packages/shared/pqrsf.schema";
import { addBusinessDays, colombiaDate } from "../../packages/shared/pqrsf-dates";
import { isAllowedOrigin } from "../../packages/shared/origins";
import { isSafeWebhookUrl } from "../quote/webhook";
import { newReference } from "../quote/reference";
import { loadPqrsfEnv } from "./env";
import { postPqrsf } from "./webhook";

// 20 000 characters for the form data plus the largest allowed attachments in Base64. Static Web Apps accepts 30 MB.
const MAX_BODY_CHARS = 20_000 + ATTACH_MAX_FILES * ATTACH_MAX_BASE64_CHARS;
const HEADERS = { "cache-control": "no-store" };
/** Spec: no more than 5 filings per hour from the same device or address. */
export const RATE_LIMIT_PER_HOUR = 5;
const MIN_FILL_MS = 3000;

export interface Deps {
  env: Record<string, string | undefined>;
  postPqrsf: typeof postPqrsf;
  now: () => Date;
  /** Returns true when this client may file now (and counts the attempt). */
  allow: (clientKey: string, now: Date) => boolean;
}

// In-memory counter per client address. A managed function can run several instances and restarts, so this is a
// best-effort brake against floods, not an exact limit; the receiver adds its own daily caps.
const hits = new Map<string, number[]>();
export function allowFiling(clientKey: string, now: Date): boolean {
  const since = now.getTime() - 3_600_000;
  const recent = (hits.get(clientKey) ?? []).filter((t) => t > since);
  if (recent.length >= RATE_LIMIT_PER_HOUR) {
    hits.set(clientKey, recent);
    return false;
  }
  recent.push(now.getTime());
  hits.set(clientKey, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => t <= since)) hits.delete(k);
  return true;
}
export const resetRateLimit = () => hits.clear();

const defaultDeps = (): Deps => ({ env: process.env, postPqrsf, now: () => new Date(), allow: allowFiling });

const fail = (status: number, body: PqrsfErrorBody): HttpResponseInit => ({ status, jsonBody: body, headers: HEADERS });

const clientKeyOf = (req: HttpRequest): string => {
  const forwarded = req.headers.get("x-azure-clientip") ?? req.headers.get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0]?.trim().replace(/:\d+$/, "") || "unknown";
};

export async function handlePqrsf(req: HttpRequest, ctx: InvocationContext, deps: Deps = defaultDeps()): Promise<HttpResponseInit> {
  const env = loadPqrsfEnv(deps.env);
  if (!env.ok) {
    ctx.error(`Invalid or missing app settings: ${env.invalid.join(", ")}`);
    return fail(500, { error: "SERVER_MISCONFIGURED" });
  }
  if (!isSafeWebhookUrl(env.value.LEADS_WEBHOOK_URL)) {
    ctx.error("LEADS_WEBHOOK_URL must use https");
    return fail(500, { error: "SERVER_MISCONFIGURED" });
  }

  const origin = req.headers.get("origin");
  if (env.value.ALLOWED_ORIGIN && !isAllowedOrigin(origin, env.value.ALLOWED_ORIGIN)) return fail(403, { error: "FORBIDDEN_ORIGIN" });

  const text = await req.text();
  if (text.length > MAX_BODY_CHARS) {
    return fail(400, { error: "VALIDATION_ERROR", issues: [{ path: "", message: "Solicitud demasiado grande" }] });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail(400, { error: "VALIDATION_ERROR", issues: [{ path: "", message: "El cuerpo debe ser JSON" }] });
  }

  const now = deps.now();
  const fillMs = typeof raw === "object" && raw !== null ? (raw as { fillMs?: unknown }).fillMs : undefined;
  const honeypot = typeof raw === "object" && raw !== null && Boolean((raw as { website?: unknown }).website);
  // A bot fills the form instantly or fills the hidden field: look like a success, store nothing.
  if (honeypot || (typeof fillMs === "number" && fillMs < MIN_FILL_MS)) {
    const decoy: PqrsfResponse = { reference: "PQRSF-0000-AAAAAA", createdAt: now.toISOString(), type: "sugerencia", deadlineDays: null, dueOn: null };
    return { status: 200, jsonBody: decoy, headers: HEADERS };
  }

  if (!deps.allow(clientKeyOf(req), now)) return fail(429, { error: "RATE_LIMITED" });

  const parsed = PqrsfRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return fail(400, {
      error: "VALIDATION_ERROR",
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  const { website: _website, fillMs: _fillMs, ...request } = parsed.data;
  const filedOn = colombiaDate(now);
  const deadlineDays = pqrsfDeadlineDays(request.type, request.detail);
  const record: PqrsfRecord = {
    kind: "pqrsf",
    reference: newReference(now, "PQRSF"),
    createdAt: now.toISOString(),
    filedOn,
    deadlineDays,
    dueOn: deadlineDays === null ? null : addBusinessDays(filedOn, deadlineDays),
    request,
  };

  // Unlike a quote, a PQRSF is a formal filing: if it could not be stored the person is told, and nothing is "accepted".
  try {
    await deps.postPqrsf(env.value.LEADS_WEBHOOK_URL, record, env.value.LEADS_WEBHOOK_SECRET);
  } catch (e) {
    ctx.error(`PQRSF ${record.reference} not stored: ${e instanceof Error ? e.message : "unknown error"}`);
    return fail(502, { error: "DELIVERY_FAILED" });
  }

  // No personal data in logs, and never the attached files.
  ctx.log(`PQRSF ${record.reference} processed (type=${request.type}, attachments=${request.attachments.length})`);
  const body: PqrsfResponse = {
    reference: record.reference,
    createdAt: record.createdAt,
    type: request.type,
    deadlineDays,
    dueOn: record.dueOn,
  };
  return { status: 200, jsonBody: body, headers: HEADERS };
}
