// Analytics hook. The site has no analytics provider yet (the Content-Security-Policy only allows its own origin), so
// this only forwards events to a data layer if one is ever added. Rule of the PQRSF channel: an event carries the type
// of request and a status code, NEVER a name, e-mail, document number or the text the person wrote.
type Params = Record<string, string | number | boolean>;

export function track(event: string, params: Params = {}): void {
  try {
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer?.push({ event, ...params });
  } catch {
    /* analytics must never break the form */
  }
}
