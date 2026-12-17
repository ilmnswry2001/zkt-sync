import { addCalendarDays } from "./date-time.ts";

export type ClearanceKind = "temporary" | "six_months";
export type ClearanceStatus = "active" | "superseded" | "revoked";
export type ClearanceEntityType = "employee" | "vehicle" | "machinery";
export type ClearanceHealth = "active" | "expiring_soon" | "expired" | "superseded" | "revoked";

export const EXPIRING_SOON_DAYS = 30;
export const TEMPORARY_CLEARANCE_DAYS = 30;

export function addCalendarMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const targetMonthIndex = month - 1 + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return new Date(Date.UTC(targetYear, normalizedMonth, clampedDay)).toISOString().slice(0, 10);
}

export function defaultClearanceExpiry(issuedAt: string, kind: ClearanceKind): string {
  return kind === "six_months"
    ? addCalendarMonths(issuedAt, 6)
    : addCalendarDays(issuedAt, TEMPORARY_CLEARANCE_DAYS);
}

export function daysBetweenDates(fromDate: string, toDate: string): number {
  const fromMs = Date.parse(`${fromDate}T00:00:00Z`);
  const toMs = Date.parse(`${toDate}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function getClearanceHealth(
  expiresAt: string,
  status: string,
  today: string,
  warningDays = EXPIRING_SOON_DAYS,
): { health: ClearanceHealth; daysRemaining: number } {
  const daysRemaining = daysBetweenDates(today, expiresAt);
  if (status === "revoked") return { health: "revoked", daysRemaining };
  if (status === "superseded") return { health: "superseded", daysRemaining };
  if (daysRemaining < 0) return { health: "expired", daysRemaining };
  if (daysRemaining <= warningDays) return { health: "expiring_soon", daysRemaining };
  return { health: "active", daysRemaining };
}

export function generateCredentialNumber(prefix: "SC" | "ID", year: string, sequenceHint?: number): string {
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const seq = sequenceHint != null ? String(sequenceHint).padStart(4, "0") : String(randomSuffix);
  return `${prefix}-${year}-${seq}`;
}
