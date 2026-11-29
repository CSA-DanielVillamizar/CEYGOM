import { createHmac } from "node:crypto";
import type { PqrsfRecord } from "../../packages/shared/pqrsf.schema";

// With attachments the receiver has to decode and store up to ~15 MB; managed functions stop at 45 s.
export const PQRSF_TIMEOUT_MS = 12_000;
export const PQRSF_TIMEOUT_WITH_FILES_MS = 35_000;

export const pqrsfTimeoutMs = (record: Pick<PqrsfRecord, "request">): number =>
  record.request.attachments.length > 0 ? PQRSF_TIMEOUT_WITH_FILES_MS : PQRSF_TIMEOUT_MS;

export interface ReceiverAnswer {
  /** The receiver kept the filing (row stored). */
  stored: true;
  /** Attachments the receiver could not store (for example its daily limit). */
  attachmentsSaved: boolean;
}

/**
 * POSTs the filing as JSON, signed with the shared secret when there is one. Resolves only when the receiver
 * confirms the row was stored; throws on network errors, timeouts, non-2xx answers and `{ ok: false }` bodies.
 * The error message never includes the URL, which may carry a secret token.
 */
export async function postPqrsf(
  url: string,
  record: PqrsfRecord,
  secret?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ReceiverAnswer> {
  const body = JSON.stringify(record);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (secret) headers["x-ceygom-signature"] = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  const res = await fetchImpl(url, { method: "POST", headers, body, signal: AbortSignal.timeout(pqrsfTimeoutMs(record)) });
  if (!res.ok) throw new Error(`Receiver responded ${res.status}`);

  const answer = await res.text().catch(() => "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer);
  } catch {
    throw new Error("Receiver answer is not JSON");
  }
  const o = (typeof parsed === "object" && parsed !== null ? parsed : {}) as { ok?: unknown; error?: unknown; attachmentsSaved?: unknown };
  if (o.ok !== true) {
    const code = typeof o.error === "string" && /^[a-z_]{1,40}$/.test(o.error) ? `: ${o.error}` : "";
    throw new Error(`Receiver rejected the filing${code}`);
  }
  return { stored: true, attachmentsSaved: o.attachmentsSaved !== false };
}
