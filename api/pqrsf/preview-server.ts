// Local preview of the PQRSF channel: serves the built site (dist/) and answers POST /api/pqrsf with the REAL function
// handler, delivering to the REAL Apps Script code running on in-memory stand-ins for Google's services (see
// appsscript-sim.ts). Nothing leaves this machine: no real sheet, Drive folder or e-mail is touched.
//
//   npm run build && node api/pqrsf/preview-server.cjs [port]      (bundled with esbuild, see docs/integraciones/pqrsf.md)
//   http://localhost:4400/pqrsf/        the page
//   http://localhost:4400/__preview/    what the receiver stored: sheet row, files, e-mails sent
import { createServer, type IncomingMessage } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { HttpRequest, InvocationContext } from "@azure/functions";
import { allowFiling, handlePqrsf } from "./handler";
import { postPqrsf } from "./webhook";
import { createSimulatedScript } from "./appsscript-sim";

const port = Number(process.argv[2] ?? 4400);
const root = resolve(process.argv[3] ?? "dist");
const WEBHOOK = "https://script.example/exec?token=preview";

// "Now" is the real clock, so deadlines in the preview are the real ones.
const script = createSimulatedScript({
  now: new Date(),
  properties: {
    WEBHOOK_TOKEN: "preview",
    RUT_FOLDER_ID: "CARPETA-PRIVADA",
    NOTIFY_EMAIL: "ventas@ejemplo.test",
    PQRSF_NOTIFY_EMAIL: "responsable-pqrsf@ejemplo.test",
    PQRSF_CC_EMAIL: "gerencia@ejemplo.test",
    SITE_URL: `http://localhost:${port}`,
  },
});

const fetchToScript = (async (url: string, init: RequestInit) => {
  script.setNow(new Date());
  const token = new URL(url).searchParams.get("token") ?? undefined;
  return new Response(JSON.stringify(script.post(JSON.parse(String(init.body)), token)), { status: 200 });
}) as unknown as typeof fetch;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".pdf": "application/pdf", ".txt": "text/plain", ".xml": "application/xml",
};

const readBody = (req: IncomingMessage) =>
  new Promise<string>((ok, fail) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => ok(Buffer.concat(parts).toString("utf8")));
    req.on("error", fail);
  });

const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function stateHtml(): string {
  const table = script.table();
  const rowsHtml = table
    .map(
      (r) =>
        `<table border="1" cellpadding="6" style="border-collapse:collapse;margin:0 0 16px">${Object.entries(r)
          .filter(([, v]) => v !== "")
          .map(([k, v]) => `<tr><th align="left" style="background:#f4f5f3">${esc(k)}</th><td style="white-space:pre-wrap">${esc(v)}</td></tr>`)
          .join("")}</table>`,
    )
    .join("");
  const mails = script.mails
    .map((m) => `<details open style="margin:0 0 12px"><summary><b>${esc(m.subject)}</b> &rarr; ${esc(m.to)}${m.cc ? ` (cc ${esc(m.cc)})` : ""}</summary><pre style="white-space:pre-wrap;background:#f4f5f3;padding:10px">${esc(m.body)}</pre></details>`)
    .join("");
  const files = script.files.map((f) => `<li><code>${esc(f.path)}/${esc(f.name)}</code> (${f.bytes} bytes, ${esc(f.mimeType)})</li>`).join("");
  return `<!doctype html><meta charset="utf-8"><title>Vista previa PQRSF: lo que guardó el receptor</title><body style="font:14px Arial;max-width:900px;margin:24px auto;padding:0 16px">
<h1>Lo que guardó el receptor (simulado)</h1><p>Hoja <b>PQRSF</b> (${table.length} fila(s)), archivos y correos. Todo es de prueba y vive solo en memoria.</p>
<h2>Hoja PQRSF</h2>${rowsHtml || "<p>Sin filas.</p>"}<h2>Carpeta privada</h2><ul>${files || "<li>Sin archivos.</li>"}</ul><h2>Correos enviados (${script.mails.length})</h2>${mails || "<p>Ninguno.</p>"}
<h2>Registro del script</h2><pre>${esc(script.logs.join("\n") || "(vacío)")}</pre></body>`;
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    if (req.method === "POST" && url.pathname === "/api/pqrsf") {
      const body = await readBody(req);
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers[k] = v;
      const request = new HttpRequest({ method: "POST", url: url.toString(), headers, body: { string: body } });
      const ctx = new InvocationContext();
      const out = await handlePqrsf(request, ctx, { env: { LEADS_WEBHOOK_URL: WEBHOOK }, postPqrsf: (u, r, s) => postPqrsf(u, r, s, fetchToScript), now: () => new Date(), allow: allowFiling });
      res.writeHead(out.status ?? 200, { "content-type": "application/json", ...(out.headers as Record<string, string>) });
      res.end(JSON.stringify(out.jsonBody ?? {}));
      return;
    }
    if (url.pathname === "/__preview/" || url.pathname === "/__preview") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(stateHtml());
      return;
    }
    if (url.pathname === "/__preview/state.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ rows: script.table(), mails: script.mails, files: script.files, logs: script.logs }));
      return;
    }
    // static files; a directory serves its index.html
    let file = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!file.startsWith(root)) throw new Error("outside root");
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) {
      res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
      res.end(existsSync(join(root, "404.html")) ? readFileSync(join(root, "404.html")) : "No encontrado");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(file));
  } catch (e) {
    res.writeHead(500);
    res.end(String(e));
  }
}).listen(port, () => console.log(`PQRSF preview: http://localhost:${port}/pqrsf/  ·  receiver state: http://localhost:${port}/__preview/`));
