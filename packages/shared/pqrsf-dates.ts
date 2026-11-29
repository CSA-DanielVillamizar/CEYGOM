// Business-day arithmetic for the PQRSF response deadlines. Pure functions (no DOM, no Node APIs): they run in the
// browser (to show the deadline before sending) and in the Azure Function (authoritative value).
// Business days exclude Saturdays, Sundays and the Colombian public holidays (Ley 51 de 1983, "Ley Emiliani").
// Dates are calendar dates in "YYYY-MM-DD" form; they carry no time zone, so there is no day-boundary drift.

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fromIso = (iso: string): Date => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};
const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);

/** Easter Sunday (Gregorian calendar, Meeus/Jones/Butcher algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

/** The same day when it is already a Monday, otherwise the next Monday (the Emiliani rule). */
const nextMonday = (d: Date): Date => addDays(d, (8 - d.getUTCDay()) % 7);

/** Colombian public holidays of a year, as sorted "YYYY-MM-DD" strings. */
export function colombianHolidays(year: number): string[] {
  const fixed = (m: number, d: number) => new Date(Date.UTC(year, m - 1, d));
  const easter = easterSunday(year);
  const list = [
    fixed(1, 1), // Año Nuevo
    nextMonday(fixed(1, 6)), // Reyes Magos
    nextMonday(fixed(3, 19)), // San José
    addDays(easter, -3), // Jueves Santo
    addDays(easter, -2), // Viernes Santo
    fixed(5, 1), // Día del Trabajo
    nextMonday(addDays(easter, 39)), // Ascensión del Señor
    nextMonday(addDays(easter, 60)), // Corpus Christi
    nextMonday(addDays(easter, 68)), // Sagrado Corazón
    nextMonday(fixed(6, 29)), // San Pedro y San Pablo
    fixed(7, 20), // Independencia
    fixed(8, 7), // Batalla de Boyacá
    nextMonday(fixed(8, 15)), // Asunción de la Virgen
    nextMonday(fixed(10, 12)), // Día de la Raza
    nextMonday(fixed(11, 1)), // Todos los Santos
    nextMonday(fixed(11, 11)), // Independencia de Cartagena
    fixed(12, 8), // Inmaculada Concepción
    fixed(12, 25), // Navidad
  ];
  // Two holidays can land on the same Monday (for example the Sagrado Corazón and San Pedro y San Pablo in 2030).
  return [...new Set(list.map(toIso))].sort();
}

/** Years whose holidays have been checked against the official calendar (see pqrsf-dates.test.ts). */
export const HOLIDAYS_CHECKED_YEARS = [2026, 2027] as const;

const cache = new Map<number, Set<string>>();
const holidaysOf = (year: number): Set<string> => {
  let set = cache.get(year);
  if (!set) {
    set = new Set(colombianHolidays(year));
    cache.set(year, set);
  }
  return set;
};

export function isBusinessDay(iso: string): boolean {
  const d = fromIso(iso);
  const dow = d.getUTCDay();
  return dow !== 0 && dow !== 6 && !holidaysOf(d.getUTCFullYear()).has(iso);
}

/**
 * Deadline counting `days` business days after `fromIso` (the filing day itself does not count, and neither does a
 * non-business filing day: the count starts on the next business day).
 */
export function addBusinessDays(fromDate: string, days: number): string {
  let d = fromIso(fromDate);
  let left = days;
  while (left > 0) {
    d = addDays(d, 1);
    if (isBusinessDay(toIso(d))) left--;
  }
  return toIso(d);
}

/** Business days left from `today` until `due` (0 when due today, negative when overdue). */
export function businessDaysUntil(today: string, due: string): number {
  if (today === due) return 0;
  const forward = today < due;
  let d = fromIso(forward ? today : due);
  const end = fromIso(forward ? due : today);
  let n = 0;
  while (d < end) {
    d = addDays(d, 1);
    if (isBusinessDay(toIso(d))) n++;
  }
  return forward ? n : -n;
}

/** Calendar date in Colombia (UTC-5, no daylight saving) for an instant. */
export function colombiaDate(now: Date): string {
  return toIso(new Date(now.getTime() - 5 * 3_600_000));
}
