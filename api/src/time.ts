export const IST_OFFSET_MINUTES = 5 * 60 + 30;

const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?([Zz]|[+-]\d{2}:\d{2})$/;

const ISO_LIKE_NO_TZ_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export type ParsedDateTime =
  | { ok: true; date: Date }
  | { ok: false; reason: "malformed" | "needs_timezone" };

/**
 * Parses an ISO 8601 date-time that must carry an explicit offset (`Z` or
 * `+05:30`). Invalid calendar values are rejected rather than rolled over.
 */
export function parseStrictDateTime(value: string): ParsedDateTime {
  const match = ISO_DATETIME_RE.exec(value);
  if (!match) {
    const naive = ISO_LIKE_NO_TZ_RE.exec(value);
    if (!naive) {
      return { ok: false, reason: "malformed" };
    }
    const year = Number(naive[1]);
    const month = Number(naive[2]);
    const day = Number(naive[3]);
    const hour = Number(naive[4] ?? "0");
    const minute = Number(naive[5] ?? "0");
    const second = Number(naive[6] ?? "0");
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > daysInMonth(year, month) ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return { ok: false, reason: "malformed" };
    }
    return { ok: false, reason: "needs_timezone" };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");
  const millis = Number((match[7] ?? "").slice(0, 3).padEnd(3, "0"));
  const zone = match[8]!;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return { ok: false, reason: "malformed" };
  }

  let offsetMinutes = 0;
  if (zone !== "Z" && zone !== "z") {
    const sign = zone.startsWith("-") ? -1 : 1;
    const offsetHour = Number(zone.slice(1, 3));
    const offsetMinute = Number(zone.slice(4, 6));
    if (
      offsetHour > 14 ||
      offsetMinute > 59 ||
      (offsetHour === 14 && offsetMinute !== 0)
    ) {
      return { ok: false, reason: "malformed" };
    }
    offsetMinutes = sign * (offsetHour * 60 + offsetMinute);
  }

  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, second, millis) -
    offsetMinutes * 60_000;
  const date = new Date(utcMs);
  if (Number.isNaN(date.getTime())) {
    return { ok: false, reason: "malformed" };
  }
  return { ok: true, date };
}

/** Parses either YYYY-MM-DD or day-first DD/MM/YYYY into a UTC-midnight date. */
export function parseDateOnly(value: string): Date | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  let year: number;
  let month: number;
  let day: number;

  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!dmy) return null;
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  }

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatDateOnly(date: Date): string {
  return [
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Formats a Date in Asia/Kolkata (+05:30), matching the dataset's sample output. */
export function formatIST(date: Date): string {
  const shifted = new Date(date.getTime() + IST_OFFSET_MINUTES * 60_000);
  return (
    `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}` +
    `T${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}:${pad2(shifted.getUTCSeconds())}+05:30`
  );
}

export function istParts(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const shifted = new Date(date.getTime() + IST_OFFSET_MINUTES * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

export function istMonthKey(date: Date): string {
  const { year, month } = istParts(date);
  return `${year}-${pad2(month)}`;
}

export function isWinterBreakIST(date: Date): boolean {
  const { month, day } = istParts(date);
  // FAQ F016: "There are no sessions from 30 December to 3 January."
  return (month === 12 && day >= 30) || (month === 1 && day <= 3);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function normalizeId(value: string): string {
  return value.trim().toUpperCase();
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
