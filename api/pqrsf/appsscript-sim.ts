// Runs the real Apps Script receiver (docs/integraciones/apps-script-*.gs) against in-memory stand-ins for Google's
// services (sheet, Drive, Gmail, properties, locks). It is used by the tests and by the local preview, so a filing can
// be followed end to end -- form -> /api/pqrsf -> receiver -> row, files, e-mails -- without touching the real account.
// It checks the script's logic; it does not replace one real filing against the deployed script.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const SCRIPT_FILES = ["apps-script-leads.gs", "apps-script-pqrsf.gs"];
const scriptsDir = new URL("../../docs/integraciones/", import.meta.url);

export interface SentMail {
  to: string;
  cc?: string;
  replyTo?: string;
  name?: string;
  subject: string;
  body: string;
  htmlBody?: string;
}
export interface StoredFile {
  path: string;
  name: string;
  mimeType: string;
  bytes: number;
  url: string;
}
export interface SimOptions {
  /** Instant the script believes it is. */
  now: Date;
  /** Script properties (WEBHOOK_TOKEN, RUT_FOLDER_ID, NOTIFY_EMAIL, ...). */
  properties: Record<string, string>;
  /** MailApp.getRemainingDailyQuota() */
  mailQuota?: number;
}

// Calendar parts in Colombia (UTC-5, no daylight saving).
const bogota = (d: Date) => new Date(d.getTime() - 5 * 3_600_000);
const p2 = (n: number) => String(n).padStart(2, "0");
function formatDate(d: Date, _tz: string, pattern: string): string {
  const b = bogota(d);
  return pattern
    .replace("yyyy", String(b.getUTCFullYear()))
    .replace("MM", p2(b.getUTCMonth() + 1))
    .replace("dd", p2(b.getUTCDate()))
    .replace("HH", p2(b.getUTCHours()))
    .replace("mm", p2(b.getUTCMinutes()));
}

/** A chainable stand-in for formatting builders (validation rules, conditional formats...). */
const chain = (): unknown => {
  const target = function () {};
  const proxy: unknown = new Proxy(target, { get: (_t, prop) => (prop === "build" ? () => ({}) : () => proxy), apply: () => proxy });
  return proxy;
};

export function createSimulatedScript(options: SimOptions) {
  const props = new Map(Object.entries(options.properties));
  const mails: SentMail[] = [];
  const files: StoredFile[] = [];
  const logs: string[] = [];
  const triggers: string[] = [];
  const rows: unknown[][] = [];
  let sheetExists = false;
  let quota = options.mailQuota ?? 90;
  let now = options.now;

  const makeSheet = (rows: unknown[][]) => ({
    getLastRow: () => rows.length,
    getSheetId: () => 7,
    setFrozenRows: () => undefined,
    setConditionalFormatRules: () => undefined,
    appendRow: (row: unknown[]) => {
      // Sheets drops the leading apostrophe that forces text.
      rows.push(row.map((v) => (typeof v === "string" && v.startsWith("'") ? v.slice(1) : v)));
    },
    getRange: (r: number, c: number, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? "")),
      setValue: (v: unknown) => {
        while (rows.length < r) rows.push([]);
        rows[r - 1]![c - 1] = v;
      },
      setFontWeight: () => undefined,
      setDataValidation: () => undefined,
    }),
  });
  const leadRows: unknown[][] = [];
  const sheet = makeSheet(rows);
  const leadSheet = makeSheet(leadRows);
  const spreadsheet = {
    getUrl: () => "https://docs.google.com/spreadsheets/d/SIM",
    getSheetByName: (name: string) => (name === "PQRSF" && sheetExists ? sheet : name === "Leads" ? leadSheet : null),
    insertSheet: (name: string) => {
      if (name === "PQRSF") sheetExists = true;
      return sheet;
    },
  };

  // Drive: a folder tree by path.
  const folderOf = (path: string) => ({
    getFoldersByName: (name: string) => {
      const known = folders.has(`${path}/${name}`);
      return { hasNext: () => known, next: () => folderOf(`${path}/${name}`) };
    },
    createFolder: (name: string) => {
      folders.add(`${path}/${name}`);
      return folderOf(`${path}/${name}`);
    },
    createFile: (blob: { name: string; mime: string; bytes: number[] }) => {
      const url = `https://drive.google.com/file/d/SIM-${files.length + 1}/view`;
      files.push({ path, name: blob.name, mimeType: blob.mime, bytes: blob.bytes.length, url });
      return { getUrl: () => url };
    },
  });
  const folders = new Set<string>();

  const sandbox: Record<string, unknown> = {
    console: { error: (m: string) => logs.push(`ERROR ${m}`), log: (m: string) => logs.push(m), warn: (m: string) => logs.push(`WARN ${m}`) },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => void props.set(k, v) }),
    },
    LockService: { getScriptLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }) },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text: string) => ({ getContent: () => text, setMimeType() { return this; } }),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      newDataValidation: () => chain(),
      newConditionalFormatRule: () => chain(),
    },
    MailApp: {
      getRemainingDailyQuota: () => quota,
      sendEmail: (m: SentMail) => {
        quota--;
        mails.push({ ...m });
      },
    },
    DriveApp: { getFolderById: (id: string) => (folders.add(`/${id}`), folderOf(`/${id}`)) },
    Utilities: {
      base64Decode: (s: string) => [...Buffer.from(s, "base64")],
      newBlob: (bytes: number[], mime: string, name: string) => ({ bytes, mime, name }),
      formatDate,
    },
    Session: { getScriptTimeZone: () => "America/Bogota" },
    ScriptApp: {
      getProjectTriggers: () => [],
      deleteTrigger: () => undefined,
      newTrigger: (fn: string) => {
        const t: Record<string, unknown> = {};
        for (const m of ["timeBased", "everyDays", "atHour", "inTimezone"]) t[m] = () => t;
        t.create = () => void triggers.push(fn);
        return t;
      },
    },
    JSON,
    Object,
    Array,
    Math,
    Number,
    String,
    parseInt,
    Date: class SimDate extends Date {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(now.getTime());
        else super(...(args as [number]));
      }
      static override now() {
        return now.getTime();
      }
    },
  };
  const context = createContext(sandbox);
  for (const file of SCRIPT_FILES) runInContext(readFileSync(new URL(file, scriptsDir), "utf8"), context, { filename: file });

  const call = (fn: string, ...args: unknown[]) => {
    (sandbox as Record<string, unknown>).__args = args;
    return runInContext(`${fn}.apply(null, __args)`, context);
  };

  return {
    /** Same call the Azure Function makes: POST with ?token= and a JSON body. Returns the parsed JSON answer. */
    post(record: unknown, token = props.get("WEBHOOK_TOKEN")): Record<string, unknown> {
      const e = { parameter: { token }, postData: { contents: typeof record === "string" ? record : JSON.stringify(record) } };
      const out = call("doPost", e) as { getContent(): string };
      return JSON.parse(out.getContent()) as Record<string, unknown>;
    },
    call,
    setNow(d: Date) {
      now = d;
    },
    setQuota(n: number) {
      quota = n;
    },
    props,
    mails,
    files,
    logs,
    triggers,
    rows,
    /** The PQRSF sheet as objects keyed by header (the header row itself is left out). */
    table(): Record<string, unknown>[] {
      const headers = (runInContext("PQRSF_HEADERS", context) as string[]).slice();
      return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
    },
  };
}
export type SimulatedScript = ReturnType<typeof createSimulatedScript>;
