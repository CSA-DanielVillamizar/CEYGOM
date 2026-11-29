// Origins the API accepts requests from (the ALLOWED_ORIGIN app setting). Pure helpers, shared by both functions.
//
// The setting holds one origin or several separated by commas, so that during a domain change the site answers on the
// temporary Azure address and on the new domain (with and without www) at the same time:
//   https://thankful-sky-016632b10.1.azurestaticapps.net,https://electrometalicasceygom.com,https://www.electrometalicasceygom.com

/** Normalizes one origin: scheme and host only, lower-case, no trailing slash. Null when it is not a plain origin. */
function normalizeOrigin(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // A path, query or credentials mean the setting was filled with a page address, not an origin.
    if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Parses the setting. Returns the normalized, de-duplicated list, or null when any entry is not a valid origin. */
export function parseOrigins(setting: string): string[] | null {
  const parts = setting.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const out: string[] = [];
  for (const part of parts) {
    const origin = normalizeOrigin(part);
    if (!origin) return null;
    if (!out.includes(origin)) out.push(origin);
  }
  return out;
}

/** True when the request's Origin header is one of the allowed origins. A missing header is never allowed. */
export function isAllowedOrigin(origin: string | null | undefined, allowed: readonly string[]): boolean {
  if (!origin) return false;
  const normalized = normalizeOrigin(origin);
  return normalized !== null && allowed.includes(normalized);
}
