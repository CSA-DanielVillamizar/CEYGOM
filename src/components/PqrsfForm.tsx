import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  ACK_ONLY_TYPES,
  ATTACH_MAX_BYTES,
  ATTACH_MAX_FILES,
  ATTACH_MAX_TOTAL_BYTES,
  DATOS_SOLICITUD,
  DOC_TYPES,
  PETICION_SOLICITA,
  PQRSF_TYPE_LABELS,
  PqrsfRequestSchema,
  QUEJA_AREAS,
  RECLAMO_ESPERA,
  RECLAMO_MOTIVOS,
  RELATIONS,
  pqrsfDeadlineDays,
  type Attachment,
  type PqrsfResponse,
  type PqrsfType,
} from "@shared/pqrsf.schema";
import { addBusinessDays, colombiaDate } from "@shared/pqrsf-dates";
import { TYPE_CARDS, consentText, fallbackContact } from "../data/pqrsf";
import { track } from "../lib/track";

// ---------------------------------------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------------------------------------

interface Draft {
  type: PqrsfType | "";
  personKind: "natural" | "empresa" | "";
  name: string;
  docType: string;
  docNumber: string;
  contactName: string;
  email: string;
  phone: string;
  city: string;
  relation: string;
  subject: string;
  description: string;
  responseMedium: "correo" | "fisico";
  postalAddress: string;
  wantsReply: boolean;
  acceptsDataPolicy: boolean;
  detail: {
    motivo: string;
    facturaPedido: string;
    cotizacion: string;
    referencia: string;
    fechaEntrega: string;
    espera: string;
    area: string;
    fechaHechos: string;
    solicita: string;
    solicitudDatos: string;
    esRepresentante: boolean;
  };
}

const emptyDraft = (): Draft => ({
  type: "",
  personKind: "",
  name: "",
  docType: "",
  docNumber: "",
  contactName: "",
  email: "",
  phone: "",
  city: "",
  relation: "",
  subject: "",
  description: "",
  responseMedium: "correo",
  postalAddress: "",
  wantsReply: false,
  acceptsDataPolicy: false,
  detail: { motivo: "", facturaPedido: "", cotizacion: "", referencia: "", fechaEntrega: "", espera: "", area: "", fechaHechos: "", solicita: "", solicitudDatos: "", esRepresentante: false },
});

type Errors = Record<string, string>;
const DRAFT_KEY = "ceygom.pqrsf.draft";

// localStorage can throw (blocked storage, private mode): the form works without it.
const safeStorage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

const blank = (v: string): string | undefined => (v.trim() === "" ? undefined : v);

/** Draft -> the object the API validates. Empty strings become undefined so optional fields stay optional. */
function payloadOf(d: Draft, attachments: Attachment[], fillMs: number, honeypot: string) {
  const ack = d.type !== "" && ACK_ONLY_TYPES.includes(d.type);
  return {
    type: d.type || undefined,
    personKind: d.personKind || undefined,
    name: blank(d.name),
    docType: d.docType || undefined,
    docNumber: blank(d.docNumber),
    contactName: d.personKind === "empresa" ? blank(d.contactName) : undefined,
    email: blank(d.email),
    phone: blank(d.phone),
    city: blank(d.city),
    relation: d.relation || undefined,
    subject: d.subject,
    description: d.description,
    responseMedium: d.responseMedium,
    postalAddress: d.responseMedium === "fisico" ? blank(d.postalAddress) : undefined,
    wantsReply: ack ? d.wantsReply : undefined,
    acceptsDataPolicy: d.acceptsDataPolicy,
    detail: {
      motivo: d.type === "reclamo" ? d.detail.motivo || undefined : undefined,
      facturaPedido: d.type === "reclamo" ? blank(d.detail.facturaPedido) : undefined,
      cotizacion: d.type === "reclamo" ? blank(d.detail.cotizacion) : undefined,
      referencia: d.type === "reclamo" ? blank(d.detail.referencia) : undefined,
      fechaEntrega: d.type === "reclamo" ? blank(d.detail.fechaEntrega) : undefined,
      espera: d.type === "reclamo" ? d.detail.espera || undefined : undefined,
      area: d.type === "queja" ? d.detail.area || undefined : undefined,
      fechaHechos: d.type === "queja" ? blank(d.detail.fechaHechos) : undefined,
      solicita: d.type === "peticion" ? d.detail.solicita || undefined : undefined,
      solicitudDatos: d.type === "datos" ? d.detail.solicitudDatos || undefined : undefined,
      esRepresentante: d.type === "datos" ? d.detail.esRepresentante : undefined,
    },
    attachments,
    website: honeypot,
    fillMs,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Attachments: images are shrunk in the browser (phone photos weigh 4-8 MB); PDF and HEIC go as they are.
// ---------------------------------------------------------------------------------------------------------------------

const formatSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function shrinkImage(file: File): Promise<Blob> {
  if (file.size < 600 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

const mimeOf = (file: File): Attachment["mimeType"] | "" => {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "application/pdf";
  if (file.type === "image/png" || name.endsWith(".png")) return "image/png";
  if (file.type === "image/jpeg" || name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (file.type === "image/heic" || file.type === "image/heif" || name.endsWith(".heic") || name.endsWith(".heif")) return "image/heic";
  return "";
};

// ---------------------------------------------------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------------------------------------------------

const inputCls = "mt-1 block min-h-11 w-full rounded-sm border border-steel-200 bg-white px-3 py-2 text-base aria-[invalid=true]:border-brand-600";

function ErrorIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}

function Field({ id, label, error, hint, optional, children }: { id: string; label: string; error?: string | undefined; hint?: string; optional?: boolean; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
        {optional && <span className="ml-1 font-normal text-steel-600">(opcional)</span>}
      </label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-sm text-steel-600">{hint}</p>}
      {error && (
        <p id={`${id}-err`} className="mt-1 flex gap-1.5 text-sm text-brand-700">
          <ErrorIcon />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: boolean) => (error ? `${id}-err` : hint ? `${id}-hint` : undefined);

const longDate = (iso: string) => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const stamp = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeStyle: "short", timeZone: "America/Bogota" }).format(new Date(iso));

const termText = (days: number | null): string => (days === null ? "Acuse de recibo" : `${days} días hábiles`);

// ---------------------------------------------------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------------------------------------------------

type Sent = PqrsfResponse & { email: string };

export default function PqrsfForm() {
  const uid = useId().replace(/:/g, "");
  const f = (n: string) => `${uid}-${n}`;
  const formRef = useRef<HTMLFormElement>(null);
  const startedAt = useRef(Date.now());
  const [d, setD] = useState<Draft>(emptyDraft);
  const [errors, setErrors] = useState<Errors>({});
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachError, setAttachError] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: "error" | "offline" | "restored"; text: string } | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [copied, setCopied] = useState(false);
  const [refs, setRefs] = useState<[string, string][]>([]);
  const pending = useRef(false);
  const confirmRef = useRef<HTMLDivElement>(null);

  // An error disappears as soon as its field is edited (the keys are the paths the schema reports).
  const clearError = (key: string) =>
    setErrors((p) => {
      if (!(key in p)) return p;
      const { [key]: _gone, ...rest } = p;
      return rest;
    });
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    clearError(k);
    setD((p) => ({ ...p, [k]: v }));
  };
  const setDetail = <K extends keyof Draft["detail"]>(k: K, v: Draft["detail"][K]) => {
    clearError(`detail.${k}`);
    setD((p) => ({ ...p, detail: { ...p.detail, [k]: v } }));
  };
  const type = d.type;
  const ackOnly = type !== "" && ACK_ONLY_TYPES.includes(type);
  const needsIdentity = type !== "" && (!ackOnly || d.wantsReply);
  const deadlineDays = type === "" ? null : pqrsfDeadlineDays(type, { solicita: d.detail.solicita as never, solicitudDatos: d.detail.solicitudDatos as never });
  const estimatedDue = useMemo(() => (deadlineDays === null ? "" : addBusinessDays(colombiaDate(new Date()), deadlineDays)), [deadlineDays]);

  // Prefill from the address (?cot=COT-2026-XXXXXX&tipo=reclamo) and restore an unsent draft.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const store = safeStorage();
    let restored: Draft | null = null;
    try {
      const raw = store?.getItem(DRAFT_KEY);
      if (raw) restored = { ...emptyDraft(), ...(JSON.parse(raw) as Partial<Draft>) };
    } catch {
      restored = null;
    }
    if (restored) {
      setD(restored);
      pending.current = true;
      setBanner({ kind: "restored", text: "Recuperamos lo que había escrito. Revise los datos y envíe de nuevo; los archivos adjuntos hay que volver a elegirlos." });
    } else {
      const cot = q.get("cot")?.toUpperCase();
      const tipo = q.get("tipo");
      setD((p) => ({
        ...p,
        type: tipo === "reclamo" || cot ? "reclamo" : p.type,
        detail: { ...p.detail, cotizacion: cot && /^COT-\d{4}-[A-Z0-9]{6}$/.test(cot) ? cot : p.detail.cotizacion },
      }));
    }
  }, []);

  // Product references for the optional autocomplete (the catalogue index is fetched only when it is needed).
  const loadRefs = useCallback(() => {
    if (refs.length) return;
    fetch("/productos/search-index.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((index: { r: [string, string][] }[]) => setRefs(index.flatMap((p) => p.r).slice(0, 800)))
      .catch(() => undefined);
  }, [refs.length]);

  // ---- validation -------------------------------------------------------------------------------------------------

  const validate = (): Errors | null => {
    const result = PqrsfRequestSchema.safeParse(payloadOf(d, attachments, Date.now() - startedAt.current, honeypot));
    if (result.success) return null;
    const out: Errors = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".");
      if (!out[key]) out[key] = issue.message;
    }
    return out;
  };

  const focusFirstError = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  // ---- sending ----------------------------------------------------------------------------------------------------

  const send = useCallback(
    async (draft: Draft, files: Attachment[]) => {
      setBusy(true);
      setBanner(null);
      try {
        const res = await fetch("/api/pqrsf", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payloadOf(draft, files, Date.now() - startedAt.current, "")),
        });
        if (res.ok) {
          const body = (await res.json()) as PqrsfResponse;
          try {
            safeStorage()?.removeItem(DRAFT_KEY);
          } catch {
            /* nothing to clear */
          }
          pending.current = false;
          setSent({ ...body, email: draft.email.trim() });
          track("pqrsf_enviada", { tipo: body.type });
          requestAnimationFrame(() => confirmRef.current?.focus());
          return;
        }
        const body = (await res.json().catch(() => null)) as { error?: string; issues?: { path: string; message: string }[] } | null;
        if (res.status === 400 && body?.issues) {
          const out: Errors = {};
          for (const i of body.issues) if (!out[i.path]) out[i.path] = i.message;
          setErrors(out);
          setBanner({ kind: "error", text: "Revise los campos marcados." });
          focusFirstError();
        } else if (res.status === 429) {
          setBanner({ kind: "error", text: `Recibimos muchas solicitudes desde este dispositivo. Intente de nuevo en una hora o puede ${fallbackContact()}.` });
        } else {
          setBanner({ kind: "error", text: `No pudimos radicar su solicitud en este momento. Lo que escribió sigue aquí: intente de nuevo en unos minutos o puede ${fallbackContact()}.` });
        }
        track("pqrsf_error_envio", { tipo: draft.type || "ninguno", estado: res.status });
      } catch {
        // No connection (fetch throws): keep the draft and send it when the signal is back.
        try {
          const { acceptsDataPolicy: _a, ...keep } = draft;
          safeStorage()?.setItem(DRAFT_KEY, JSON.stringify({ ...keep, acceptsDataPolicy: draft.acceptsDataPolicy }));
        } catch {
          /* storage unavailable: the text stays on screen anyway */
        }
        pending.current = true;
        setBanner({ kind: "offline", text: "Sin conexión. Su solicitud se enviará cuando vuelva la señal." });
        track("pqrsf_error_envio", { tipo: draft.type || "ninguno", estado: 0 });
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  // When the signal comes back, send what is waiting.
  useEffect(() => {
    const onOnline = () => {
      if (pending.current && !busy && d.type) void send(d, attachments);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [busy, d, attachments, send]);

  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (busy) return;
    const found = validate();
    if (found) {
      setErrors(found);
      setBanner({ kind: "error", text: "Revise los campos marcados." });
      focusFirstError();
      return;
    }
    setErrors({});
    void send(d, attachments);
  };

  // ---- attachments ------------------------------------------------------------------------------------------------

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(e.target.files ?? [])];
    e.target.value = "";
    setAttachError("");
    let next = [...attachments];
    for (const file of picked) {
      if (next.length >= ATTACH_MAX_FILES) {
        setAttachError("Puede adjuntar hasta 5 archivos.");
        break;
      }
      const mime = mimeOf(file);
      if (!mime) {
        setAttachError(`"${file.name}" no es un formato permitido. Use JPG, PNG, PDF o HEIC.`);
        continue;
      }
      const blob = mime === "image/jpeg" || mime === "image/png" ? await shrinkImage(file) : file;
      const mimeOut = blob === file ? mime : "image/jpeg";
      if (blob.size > ATTACH_MAX_BYTES) {
        setAttachError(`"${file.name}" supera 10 MB. Puede enviar fotos más livianas o ${fallbackContact()}.`);
        continue;
      }
      if (next.reduce((s, a) => s + a.sizeBytes, 0) + blob.size > ATTACH_MAX_TOTAL_BYTES) {
        setAttachError("Los adjuntos suman más de 15 MB. Quite alguno o envíe fotos más livianas.");
        continue;
      }
      const name = mimeOut === "image/jpeg" && !/\.jpe?g$/i.test(file.name) ? file.name.replace(/\.[^.]+$/, "") + ".jpg" : file.name;
      next = [...next, { fileName: name.slice(0, 120), mimeType: mimeOut, sizeBytes: blob.size, contentBase64: await toBase64(blob) }];
    }
    setAttachments(next);
    clearError("attachments");
  };

  // ---- render helpers ---------------------------------------------------------------------------------------------

  const e = (k: string) => errors[k];
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the number is on screen to copy by hand */
    }
  };
  const reset = () => {
    setSent(null);
    setD(emptyDraft());
    setAttachments([]);
    setErrors({});
    setBanner(null);
    startedAt.current = Date.now();
    window.scrollTo({ top: 0 });
  };
  const chooseType = (t: PqrsfType) => {
    set("type", t);
    track("pqrsf_tipo_seleccionado", { tipo: t });
  };

  // ---- confirmation -----------------------------------------------------------------------------------------------

  if (sent) {
    return (
      <div ref={confirmRef} tabIndex={-1} role="status" className="border border-steel-200 bg-white p-6 outline-none sm:p-8">
        <svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-steel-900">
          <circle cx="12" cy="12" r="10" />
          <path d="m9 12 2 2 4-4" />
        </svg>
        <h2 className="mt-3 text-2xl font-bold">Recibimos su solicitud</h2>
        <p className="mt-4 text-sm text-steel-600">Número de radicado</p>
        <p className="mt-1 flex flex-wrap items-center gap-3">
          <span data-radicado className="font-mono text-3xl font-semibold tracking-wide text-brand-600">{sent.reference}</span>
          <button type="button" onClick={() => copy(sent.reference)} className="min-h-11 rounded-sm border border-steel-200 px-3 text-sm font-semibold hover:border-brand-600">
            {copied ? "Copiado" : "Copiar"}
          </button>
        </p>
        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-steel-600">Radicada el</dt>
            <dd className="font-mono">{stamp(sent.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-steel-600">Tipo</dt>
            <dd className="font-semibold">{PQRSF_TYPE_LABELS[sent.type]}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-steel-600">Fecha máxima de respuesta</dt>
            <dd className="font-mono">{sent.dueOn ? `${longDate(sent.dueOn)} (${sent.deadlineDays} días hábiles)` : "Esta solicitud solo lleva acuse de recibo: la compartimos con el equipo."}</dd>
          </div>
        </dl>
        {sent.email && <p className="mt-5 text-sm">Le enviamos una copia a <strong>{sent.email}</strong>.</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/" className="chaflan inline-flex min-h-11 items-center bg-brand-600 px-6 font-semibold text-white hover:bg-brand-700">Volver al inicio</a>
          <button type="button" onClick={reset} className="min-h-11 rounded-sm border border-steel-200 bg-white px-6 font-semibold hover:border-brand-600">Radicar otra solicitud</button>
        </div>
      </div>
    );
  }

  // ---- form -------------------------------------------------------------------------------------------------------

  const mainCards = TYPE_CARDS.filter((c) => c.id !== "datos");
  const dataCard = TYPE_CARDS.find((c) => c.id === "datos")!;
  const card = (c: (typeof TYPE_CARDS)[number]) => (
    <div key={c.id} className="chaflan-borde has-[:checked]:bg-steel-900 has-[:checked]:p-[2px]">
      <label htmlFor={f(`t-${c.id}`)} className="relative flex cursor-pointer flex-col gap-2 p-4 has-[:checked]:bg-steel-50 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:-outline-offset-4 has-[:focus-visible]:outline-brand-600">
        <input id={f(`t-${c.id}`)} type="radio" name={f("type")} value={c.id} checked={type === c.id} onChange={() => chooseType(c.id)} className="peer sr-only" required aria-describedby={f(`t-${c.id}-d`)} />
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-steel-900">
          {c.icon.map((p) => <path key={p} d={p} />)}
        </svg>
        <span className="font-display text-lg font-bold">{c.label}</span>
        <span id={f(`t-${c.id}-d`)} className="text-sm text-steel-600">{c.text}</span>
        <span className="mt-auto font-mono text-xs text-steel-800">{c.term}</span>
      </label>
    </div>
  );

  const consent = consentText();
  const policyPhrase = "política de tratamiento de datos personales";
  const [consentBefore, consentAfter] = consent.split(policyPhrase) as [string, string];

  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-label="Formulario de PQRSF" className="space-y-8">
      {banner && (
        <div role={banner.kind === "error" ? "alert" : "status"} className={`flex gap-2 border-l-4 bg-white p-4 text-sm ${banner.kind === "error" ? "border-brand-600" : "border-steel-900"}`}>
          {banner.kind === "error" && <ErrorIcon />}
          <span>{banner.text}</span>
        </div>
      )}

      <fieldset>
        <legend className="font-display text-xl font-bold">¿Qué quiere radicar?</legend>
        <p className="mt-1 text-sm text-steel-600">Elija una opción. Después le mostramos solo los datos que hacen falta.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{mainCards.map(card)}</div>
        <div className="mt-4 border-t border-steel-200 pt-4">
          <div className="max-w-md">{card(dataCard)}</div>
        </div>
        {e("type") && <p id={f("type-err")} className="mt-2 flex gap-1.5 text-sm text-brand-700"><ErrorIcon /><span>{e("type")}</span></p>}
      </fieldset>

      {type !== "" && (
        <>
          <p className="border-l-4 border-steel-900 bg-white p-4 text-sm" data-plazo>
            <strong>Plazo de respuesta: </strong>
            {termText(deadlineDays)}
            {estimatedDue && <> · si la radica hoy, a más tardar el <span className="font-mono">{longDate(estimatedDue)}</span></>}
            {deadlineDays === null && " · no tiene plazo legal, pero la leemos y la compartimos con el equipo."}
          </p>

          {ackOnly && (
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 h-5 w-5" checked={d.wantsReply} onChange={(ev) => set("wantsReply", ev.target.checked)} />
              <span>Quiero recibir respuesta. <span className="text-steel-600">Si no la marca, no necesitamos ningún dato personal.</span></span>
            </label>
          )}

          <fieldset className="space-y-4">
            <legend className="font-display text-xl font-bold">{needsIdentity ? "Sus datos" : "Sus datos (opcionales)"}</legend>
            <div role="radiogroup" aria-label="Tipo de persona" className="flex flex-wrap gap-3">
              {([["natural", "Persona natural"], ["empresa", "Empresa"]] as const).map(([v, label], i) => (
                <label key={v} className="flex min-h-11 items-center gap-2 rounded-sm border border-steel-200 bg-white px-4 has-[:checked]:border-steel-900 has-[:checked]:bg-steel-50">
                  <input type="radio" name={f("kind")} value={v} checked={d.personKind === v} onChange={() => set("personKind", v)} aria-invalid={i === 0 && !!e("personKind")} aria-describedby={e("personKind") ? f("kind-err") : undefined} />
                  {label}
                </label>
              ))}
            </div>
            {e("personKind") && <p id={f("kind-err")} className="flex gap-1.5 text-sm text-brand-700"><ErrorIcon /><span>{e("personKind")}</span></p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field id={f("name")} label={d.personKind === "empresa" ? "Razón social" : "Nombre completo"} optional={!needsIdentity} error={e("name")}>
                  <input id={f("name")} className={inputCls} autoComplete={d.personKind === "empresa" ? "organization" : "name"} value={d.name} onChange={(ev) => set("name", ev.target.value)} aria-invalid={!!e("name")} aria-describedby={describedBy(f("name"), e("name"))} />
                </Field>
              </div>
              <Field id={f("docType")} label="Tipo de documento" optional={!needsIdentity || ackOnly} error={e("docType")}>
                <select id={f("docType")} className={inputCls} value={d.docType} onChange={(ev) => set("docType", ev.target.value)} aria-invalid={!!e("docType")} aria-describedby={describedBy(f("docType"), e("docType"))}>
                  <option value="">Elija…</option>
                  {DOC_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </Field>
              <Field id={f("docNumber")} label="Número de documento" optional={!needsIdentity || ackOnly} error={e("docNumber")} hint={d.docType === "NIT" ? "Puede incluir el dígito de verificación, por ejemplo 900456873-5." : undefined}>
                <input id={f("docNumber")} className={`${inputCls} font-mono`} autoComplete="off" value={d.docNumber} onChange={(ev) => set("docNumber", ev.target.value)} aria-invalid={!!e("docNumber")} aria-describedby={describedBy(f("docNumber"), e("docNumber"), d.docType === "NIT")} />
              </Field>
              {d.personKind === "empresa" && (
                <div className="sm:col-span-2">
                  <Field id={f("contact")} label="Nombre de contacto" optional={ackOnly} error={e("contactName")}>
                    <input id={f("contact")} className={inputCls} autoComplete="name" value={d.contactName} onChange={(ev) => set("contactName", ev.target.value)} aria-invalid={!!e("contactName")} aria-describedby={describedBy(f("contact"), e("contactName"))} />
                  </Field>
                </div>
              )}
              <Field id={f("email")} label="Correo electrónico" optional={!needsIdentity} error={e("email")} hint="Aquí le enviamos el número de radicado y la respuesta.">
                <input id={f("email")} type="email" className={inputCls} autoComplete="email" value={d.email} onChange={(ev) => set("email", ev.target.value)} aria-invalid={!!e("email")} aria-describedby={describedBy(f("email"), e("email"), true)} />
              </Field>
              <Field id={f("phone")} label="Celular" optional error={e("phone")}>
                <input id={f("phone")} type="tel" className={inputCls} autoComplete="tel" inputMode="tel" value={d.phone} onChange={(ev) => set("phone", ev.target.value)} aria-invalid={!!e("phone")} aria-describedby={describedBy(f("phone"), e("phone"))} />
              </Field>
              <Field id={f("city")} label="Ciudad" optional>
                <input id={f("city")} className={inputCls} autoComplete="address-level2" value={d.city} onChange={(ev) => set("city", ev.target.value)} />
              </Field>
              <Field id={f("relation")} label="Relación con Ceygom" optional>
                <select id={f("relation")} className={inputCls} value={d.relation} onChange={(ev) => set("relation", ev.target.value)}>
                  <option value="">Elija…</option>
                  {RELATIONS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </Field>
            </div>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="font-display text-xl font-bold">Su solicitud</legend>

            {type === "reclamo" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id={f("motivo")} label="Motivo" error={e("detail.motivo")}>
                  <select id={f("motivo")} className={inputCls} value={d.detail.motivo} onChange={(ev) => setDetail("motivo", ev.target.value)} aria-invalid={!!e("detail.motivo")} aria-describedby={describedBy(f("motivo"), e("detail.motivo"))}>
                    <option value="">Elija…</option>
                    {RECLAMO_MOTIVOS.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </Field>
                <Field id={f("espera")} label="Qué espera que hagamos" error={e("detail.espera")}>
                  <select id={f("espera")} className={inputCls} value={d.detail.espera} onChange={(ev) => setDetail("espera", ev.target.value)} aria-invalid={!!e("detail.espera")} aria-describedby={describedBy(f("espera"), e("detail.espera"))}>
                    <option value="">Elija…</option>
                    {RECLAMO_ESPERA.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </Field>
                <Field id={f("factura")} label="N.º de factura o de pedido" hint="Recomendado: nos ayuda a ubicar su caso más rápido.">
                  <input id={f("factura")} className={`${inputCls} font-mono`} autoComplete="off" value={d.detail.facturaPedido} onChange={(ev) => setDetail("facturaPedido", ev.target.value)} aria-describedby={f("factura-hint")} />
                </Field>
                <Field id={f("cot")} label="N.º de cotización" optional error={e("detail.cotizacion")} hint="Formato COT-AAAA-XXXXXX.">
                  <input id={f("cot")} className={`${inputCls} font-mono uppercase`} autoComplete="off" maxLength={15} value={d.detail.cotizacion} onChange={(ev) => setDetail("cotizacion", ev.target.value)} aria-invalid={!!e("detail.cotizacion")} aria-describedby={describedBy(f("cot"), e("detail.cotizacion"), true)} />
                </Field>
                <Field id={f("ref")} label="Referencia del producto" optional hint="Escriba o elija del catálogo, por ejemplo CN0801.">
                  <input id={f("ref")} className={`${inputCls} font-mono uppercase`} autoComplete="off" list={f("refs")} maxLength={40} value={d.detail.referencia} onFocus={loadRefs} onChange={(ev) => setDetail("referencia", ev.target.value)} aria-describedby={f("ref-hint")} />
                  <datalist id={f("refs")}>{refs.map(([code, text]) => <option key={code} value={code}>{text}</option>)}</datalist>
                </Field>
                <Field id={f("entrega")} label="Fecha de entrega" optional>
                  <input id={f("entrega")} type="date" className={inputCls} value={d.detail.fechaEntrega} onChange={(ev) => setDetail("fechaEntrega", ev.target.value)} />
                </Field>
              </div>
            )}

            {type === "queja" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id={f("area")} label="Área o persona" error={e("detail.area")}>
                  <select id={f("area")} className={inputCls} value={d.detail.area} onChange={(ev) => setDetail("area", ev.target.value)} aria-invalid={!!e("detail.area")} aria-describedby={describedBy(f("area"), e("detail.area"))}>
                    <option value="">Elija…</option>
                    {QUEJA_AREAS.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </Field>
                <Field id={f("hechos")} label="Fecha aproximada de los hechos" optional>
                  <input id={f("hechos")} type="date" className={inputCls} value={d.detail.fechaHechos} onChange={(ev) => setDetail("fechaHechos", ev.target.value)} />
                </Field>
              </div>
            )}

            {type === "peticion" && (
              <Field id={f("solicita")} label="Qué solicita" error={e("detail.solicita")}>
                <select id={f("solicita")} className={inputCls} value={d.detail.solicita} onChange={(ev) => setDetail("solicita", ev.target.value)} aria-invalid={!!e("detail.solicita")} aria-describedby={describedBy(f("solicita"), e("detail.solicita"))}>
                  <option value="">Elija…</option>
                  {PETICION_SOLICITA.map((m) => <option key={m}>{m}</option>)}
                </select>
              </Field>
            )}

            {type === "datos" && (
              <div className="space-y-4">
                <Field id={f("datos")} label="Solicitud" error={e("detail.solicitudDatos")}>
                  <select id={f("datos")} className={inputCls} value={d.detail.solicitudDatos} onChange={(ev) => setDetail("solicitudDatos", ev.target.value)} aria-invalid={!!e("detail.solicitudDatos")} aria-describedby={describedBy(f("datos"), e("detail.solicitudDatos"))}>
                    <option value="">Elija…</option>
                    {DATOS_SOLICITUD.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </Field>
                <label className="flex min-h-11 items-start gap-3 text-sm">
                  <input type="checkbox" className="mt-1 h-5 w-5" checked={d.detail.esRepresentante} onChange={(ev) => setDetail("esRepresentante", ev.target.checked)} />
                  <span>Soy representante o causahabiente del titular. <span className="text-steel-600">Adjunte el documento que lo acredita.</span></span>
                </label>
              </div>
            )}

            <Field id={f("subject")} label="Asunto" error={e("subject")}>
              <input id={f("subject")} className={inputCls} maxLength={120} value={d.subject} onChange={(ev) => set("subject", ev.target.value)} aria-invalid={!!e("subject")} aria-describedby={describedBy(f("subject"), e("subject"))} />
            </Field>

            <Field id={f("desc")} label="Descripción" error={e("description")} hint={`${d.description.trim().length}/4000 caracteres · mínimo 20`}>
              <textarea id={f("desc")} rows={6} maxLength={4000} className={inputCls} value={d.description} onChange={(ev) => set("description", ev.target.value)} aria-invalid={!!e("description")} aria-describedby={describedBy(f("desc"), e("description"), true)} />
            </Field>

            <div>
              <label htmlFor={f("files")} className="block text-sm font-semibold">
                Adjuntos <span className="font-normal text-steel-600">(opcional)</span>
              </label>
              {type === "reclamo" && <p className="mt-1 text-sm text-steel-600">Las fotos del problema y de la etiqueta o placa del producto nos ayudan a resolver más rápido.</p>}
              <input id={f("files")} type="file" multiple accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif,application/pdf,.pdf" onChange={onFiles} className="mt-2 block w-full text-sm file:mr-3 file:min-h-11 file:rounded-sm file:border file:border-steel-200 file:bg-white file:px-4 file:font-semibold" aria-describedby={f("files-hint")} />
              <p id={f("files-hint")} className="mt-1 text-sm text-steel-600">Hasta 5 archivos de 10 MB (JPG, PNG, PDF o HEIC). Las fotos se reducen en su dispositivo antes de enviarse.</p>
              {(attachError || e("attachments")) && <p role="alert" className="mt-1 flex gap-1.5 text-sm text-brand-700"><ErrorIcon /><span>{attachError || e("attachments")}</span></p>}
              {attachments.length > 0 && (
                <ul className="mt-2 divide-y divide-steel-200 border border-steel-200 bg-white text-sm">
                  {attachments.map((a, i) => (
                    <li key={`${a.fileName}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="truncate">{a.fileName} <span className="font-mono text-steel-600">{formatSize(a.sizeBytes)}</span></span>
                      <button type="button" onClick={() => setAttachments(attachments.filter((_, j) => j !== i))} className="min-h-11 shrink-0 px-2 font-semibold text-brand-700 underline" aria-label={`Quitar ${a.fileName}`}>Quitar</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </fieldset>

          {(
            <fieldset className="space-y-3">
              <legend className="font-display text-xl font-bold">Cómo le respondemos</legend>
              <div role="radiogroup" aria-label="Medio de respuesta" className="flex flex-wrap gap-3">
                {([["correo", "Por correo electrónico"], ["fisico", "Por correo físico"]] as const).map(([v, label]) => (
                  <label key={v} className="flex min-h-11 items-center gap-2 rounded-sm border border-steel-200 bg-white px-4 has-[:checked]:border-steel-900 has-[:checked]:bg-steel-50">
                    <input type="radio" name={f("medium")} value={v} checked={d.responseMedium === v} onChange={() => set("responseMedium", v)} />
                    {label}
                  </label>
                ))}
              </div>
              {d.responseMedium === "fisico" && (
                <Field id={f("postal")} label="Dirección para enviar la respuesta" error={e("postalAddress")}>
                  <input id={f("postal")} className={inputCls} autoComplete="street-address" value={d.postalAddress} onChange={(ev) => set("postalAddress", ev.target.value)} aria-invalid={!!e("postalAddress")} aria-describedby={describedBy(f("postal"), e("postalAddress"))} />
                </Field>
              )}
            </fieldset>
          )}

          {(needsIdentity || d.name || d.email || d.phone || d.docNumber) && (
            <div>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={d.acceptsDataPolicy} onChange={(ev) => set("acceptsDataPolicy", ev.target.checked)} aria-invalid={!!e("acceptsDataPolicy")} aria-describedby={e("acceptsDataPolicy") ? f("consent-err") : undefined} />
                <span>
                  {consentBefore}
                  <a className="text-brand-700 underline" href="/privacidad/" target="_blank" rel="noopener noreferrer">{policyPhrase}</a>
                  {consentAfter}
                </span>
              </label>
              {e("acceptsDataPolicy") && <p id={f("consent-err")} className="mt-1 flex gap-1.5 text-sm text-brand-700"><ErrorIcon /><span>{e("acceptsDataPolicy")}</span></p>}
            </div>
          )}

          {/* Honeypot: people never see it. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>Sitio web<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(ev) => setHoneypot(ev.target.value)} /></label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className="chaflan min-h-12 bg-brand-600 px-8 font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {busy ? "Enviando…" : "Radicar solicitud"}
            </button>
            <p className="text-sm text-steel-600">Al radicar recibe un número para hacer seguimiento.</p>
          </div>
        </>
      )}
    </form>
  );
}
