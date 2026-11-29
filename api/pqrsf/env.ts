import { z } from "zod";

// App settings arrive as strings; an empty value means "not set".
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

// The PQRSF channel reuses the receiver of the quote form (same Apps Script web app, token and secret). Unlike a quote,
// a PQRSF must never be "accepted" without being stored, so the receiver is required here.
const EnvSchema = z.object({
  LEADS_WEBHOOK_URL: z.string().url(),
  LEADS_WEBHOOK_SECRET: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  ALLOWED_ORIGIN: z.preprocess(blankToUndefined, z.string().url().optional()),
});

export type PqrsfEnv = z.infer<typeof EnvSchema>;
export type PqrsfEnvResult = { ok: true; value: PqrsfEnv } | { ok: false; invalid: string[] };

/** Returns the names of the invalid or missing variables, never their values. */
export function loadPqrsfEnv(source: Record<string, string | undefined> = process.env): PqrsfEnvResult {
  const parsed = EnvSchema.safeParse(source);
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, invalid: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] };
}
