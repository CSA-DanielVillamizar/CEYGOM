// Checks which Origin headers the API accepts, WITHOUT creating any request:
//
//   node scripts/verify-origins.mjs https://thankful-sky-016632b10.1.azurestaticapps.net
//
// Why not OPTIONS: Static Web Apps answers the browser's OPTIONS preflight itself (204 for every origin), so an OPTIONS
// check cannot tell an allowed origin from a forbidden one. The origin check lives in the POST handlers of /api/quote and
// /api/pqrsf. This script sends a POST with the anti-spam trap field filled ("website"): an allowed origin gets a 200
// decoy answer and nothing is stored, nothing is sent to the sheet or by e-mail; a forbidden one gets 403 FORBIDDEN_ORIGIN.
// It also prints the OPTIONS status for reference.
import https from "node:https";

const site = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https:\/\//.test(site)) {
  console.error("Uso: node scripts/verify-origins.mjs https://sitio");
  process.exit(2);
}
// Origins the API must accept, and one it must refuse (override with --allow=a,b --deny=c).
const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3).split(",") ?? fallback);
const allow = arg("allow", [
  "https://thankful-sky-016632b10.1.azurestaticapps.net",
  "https://electrometalicasceygom.com",
  "https://www.electrometalicasceygom.com",
]);
const deny = arg("deny", ["https://evil.example", "https://electrometalicasceygom.com.evil.example"]);

function call(method, path, origin, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      site + path,
      {
        method,
        headers: {
          Origin: origin,
          "content-type": "application/json",
          // Without it Node sends the body chunked and the function answers 500.
          ...(body ? { "content-length": Buffer.byteLength(body) } : {}),
          ...(method === "OPTIONS" ? { "Access-Control-Request-Method": "POST" } : {}),
        },
        timeout: 20000,
      },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode, text }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

let bad = 0;
for (const path of ["/api/quote", "/api/pqrsf"]) {
  for (const [origin, expected] of [...allow.map((o) => [o, 200]), ...deny.map((o) => [o, 403])]) {
    const opt = await call("OPTIONS", path, origin);
    const post = await call("POST", path, origin, JSON.stringify({ website: "prueba" }));
    const ok = post.status === expected;
    if (!ok) bad++;
    console.log(`${ok ? "OK   " : "FALLO"} ${path}  Origin ${origin}  POST señuelo ${post.status} (esperado ${expected})  [OPTIONS ${opt.status}]`);
  }
}
console.log(bad ? `\n${bad} comprobaciones fallaron.` : "\nTodas las comprobaciones correctas.");
process.exit(bad ? 1 : 0);
