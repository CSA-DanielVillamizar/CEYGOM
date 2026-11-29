import { describe, expect, it } from "vitest";
import { isAllowedOrigin, parseOrigins } from "./origins";

const AZURE = "https://thankful-sky-016632b10.1.azurestaticapps.net";
const APEX = "https://electrometalicasceygom.com";
const WWW = "https://www.electrometalicasceygom.com";

describe("parseOrigins", () => {
  it("reads one origin", () => {
    expect(parseOrigins(APEX)).toEqual([APEX]);
  });
  it("reads the transition setting: Azure address, domain and www at once", () => {
    expect(parseOrigins(`${AZURE},${APEX},${WWW}`)).toEqual([AZURE, APEX, WWW]);
  });
  it("tolerates spaces, a trailing slash, upper case and repeated entries", () => {
    expect(parseOrigins(` ${APEX}/ , HTTPS://ElectroMetalicasCeygom.com ,${WWW}`)).toEqual([APEX, WWW]);
  });
  it("refuses entries that are not a plain origin, so a wrong setting fails loudly", () => {
    expect(parseOrigins("electrometalicasceygom.com")).toBeNull();
    expect(parseOrigins(`${APEX}/cotizador/`)).toBeNull();
    expect(parseOrigins(`${APEX}?x=1`)).toBeNull();
    expect(parseOrigins("ftp://electrometalicasceygom.com")).toBeNull();
    expect(parseOrigins(`${APEX},no-es-url`)).toBeNull();
    expect(parseOrigins(" , ")).toBeNull();
  });
});

describe("isAllowedOrigin", () => {
  const allowed = [AZURE, APEX, WWW];
  it("accepts each listed origin", () => {
    for (const o of allowed) expect(isAllowedOrigin(o, allowed)).toBe(true);
  });
  it("accepts the same origin with a different case or a trailing slash", () => {
    expect(isAllowedOrigin("https://ELECTROMETALICASCEYGOM.com/", allowed)).toBe(true);
  });
  it("refuses other hosts, other schemes, a subdomain that is not listed and look-alikes", () => {
    expect(isAllowedOrigin("https://otro.example", allowed)).toBe(false);
    expect(isAllowedOrigin("http://electrometalicasceygom.com", allowed)).toBe(false);
    expect(isAllowedOrigin("https://api.electrometalicasceygom.com", allowed)).toBe(false);
    expect(isAllowedOrigin("https://electrometalicasceygom.com.evil.example", allowed)).toBe(false);
    expect(isAllowedOrigin("https://electrometalicasceygom.com:8443", allowed)).toBe(false);
  });
  it("refuses a missing or malformed Origin", () => {
    expect(isAllowedOrigin(null, allowed)).toBe(false);
    expect(isAllowedOrigin("", allowed)).toBe(false);
    expect(isAllowedOrigin("null", allowed)).toBe(false);
  });
});
