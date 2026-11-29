import { describe, expect, it } from "vitest";
import { addBusinessDays, businessDaysUntil, colombianHolidays, colombiaDate, easterSunday, isBusinessDay } from "./pqrsf-dates";

describe("colombianHolidays", () => {
  it("matches the official 2026 calendar", () => {
    expect(colombianHolidays(2026)).toEqual([
      "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-01", "2026-05-18",
      "2026-06-08", "2026-06-15", "2026-06-29", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12",
      "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
    ]);
  });
  it("matches the official 2027 calendar", () => {
    expect(colombianHolidays(2027)).toEqual([
      "2027-01-01", "2027-01-11", "2027-03-22", "2027-03-25", "2027-03-26", "2027-05-01", "2027-05-10",
      "2027-05-31", "2027-06-07", "2027-07-05", "2027-07-20", "2027-08-07", "2027-08-16", "2027-10-18",
      "2027-11-01", "2027-11-15", "2027-12-08", "2027-12-25",
    ]);
  });
  it("finds Easter", () => {
    expect(easterSunday(2026).toISOString().slice(0, 10)).toBe("2026-04-05");
    expect(easterSunday(2027).toISOString().slice(0, 10)).toBe("2027-03-28");
  });
});

describe("business days", () => {
  it("excludes weekends and holidays", () => {
    expect(isBusinessDay("2026-12-08")).toBe(false); // holiday on a Tuesday
    expect(isBusinessDay("2026-12-05")).toBe(false); // Saturday
    expect(isBusinessDay("2026-12-09")).toBe(true);
  });
  it("starts counting on the next business day", () => {
    // Friday 2026-12-04, 1 business day -> Monday 7th (Tuesday 8th is a holiday)
    expect(addBusinessDays("2026-12-04", 1)).toBe("2026-12-07");
    expect(addBusinessDays("2026-12-04", 2)).toBe("2026-12-09");
    // Filed on a Saturday: the count starts on Monday
    expect(addBusinessDays("2026-12-05", 1)).toBe("2026-12-07");
  });
  it("a Friday before a holiday Monday skips the long weekend", () => {
    // Friday 2026-11-13, Monday 16th is a holiday: 1 business day -> Tuesday 17th
    expect(addBusinessDays("2026-11-13", 1)).toBe("2026-11-17");
  });
  it("15 business days across the December holidays", () => {
    expect(addBusinessDays("2026-12-01", 15)).toBe("2026-12-23");
  });
  it("counts business days until a date, with the sign for overdue", () => {
    expect(businessDaysUntil("2026-12-04", "2026-12-07")).toBe(1);
    expect(businessDaysUntil("2026-12-07", "2026-12-07")).toBe(0);
    expect(businessDaysUntil("2026-12-09", "2026-12-07")).toBe(-1);
  });
  it("converts an instant to the calendar date in Colombia", () => {
    expect(colombiaDate(new Date("2026-12-05T03:00:00Z"))).toBe("2026-12-04");
    expect(colombiaDate(new Date("2026-12-05T05:00:00Z"))).toBe("2026-12-05");
  });
});
