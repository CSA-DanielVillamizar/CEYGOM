import { z } from "zod";
import { parseOrigins } from "../../packages/shared/origins";

// App settings arrive as strings; an empty value means "not set".
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

// The PQRSF channel reuses the receiver of the quote form (same Apps Script web app, token and secret). Unlike a quote,
// a PQRSF must never be "accepted" without being stored, so the receiver is required here.
const EnvSchema = z.object({
  LEADS_WEBHOOK_URL: z.string().url(),
  LEADS_WEBHOOK_SECRET: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  // One origin or several separated by commas (Azure address and the domain, with and without www, during a domain change).
  ALLOWED_ORIGIN: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((v, ctx) => {
        const list = parseOrigins(v);
        if (!list) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "ALLOWED_ORIGIN must be one or more origins (https://host) separated by commas" });
          return z.NEVER;
        }
        return list;
      })
      .optional(),
  ),
});

export type PqrsfEnv = z.infer<typeof EnvSchema>;
export type PqrsfEnvResult = { ok: true; value: PqrsfEnv } | { ok: false; invalid: string[] };

/** Returns the names of the invalid or missing variables, never their values. */
export function loadPqrsfEnv(source: Record<string, string | undefined> = process.env): PqrsfEnvResult {
  const parsed = EnvSchema.safeParse(source);
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, invalid: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] };
}
