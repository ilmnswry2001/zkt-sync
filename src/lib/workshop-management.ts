/** Display only. Keep the complete stored role for wage lookups and editing. */
export function workshopDisplayRole(...sources: (string | null | undefined)[]): string | null {
  for (const source of sources) {
    const role = source?.split("/").map(part => part.trim()).find(Boolean);
    if (role) return role;
  }
  return null;
}

/** Move a workshop without losing entries hidden by a site/search filter. */
export function reorderWorkshopIds(
  ids: readonly string[],
  source: string,
  target: string,
): string[] {
  const result = [...ids];
  const from = result.indexOf(source);
  const to = result.indexOf(target);
  if (from < 0 || to < 0 || from === to) return result;
  result.splice(to, 0, result.splice(from, 1)[0]);
  return result;
}

/** Inclusive days; dates are UTC calendar dates so DST cannot change the count. */
export function workshopPeriodDays(start: string, end: string): number {
  const parse = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
      ? time
      : NaN;
  };
  const days = (parse(end) - parse(start)) / 86_400_000 + 1;
  return Number.isInteger(days) && days >= 1 && days <= 366 ? days : 0;
}

export type WorkshopSiteOption = { id: string; name: string; ctr_code: string | null };
export const workshopSiteLabel = (site: WorkshopSiteOption) =>
  `${site.ctr_code || "دون كود CTR"} — ${site.name}`;

export function matchWorkshopPunches(
  members: readonly { workshop_id: string; employee_id: string; employee: { employee_no: string } }[],
  punches: readonly { employee_id: string | null; employee_no: string }[],
) {
  const punchIds = new Set(punches.map((punch) => punch.employee_id));
  const punchNumbers = new Set(punches.map((punch) => punch.employee_no));
  const byWorkshop = new Map<string, Set<string>>();
  const employees = new Set<string>();

  for (const member of members) {
    if (!punchIds.has(member.employee_id) && !punchNumbers.has(member.employee.employee_no)) continue;
    const matches = byWorkshop.get(member.workshop_id) ?? new Set<string>();
    matches.add(member.employee_id);
    byWorkshop.set(member.workshop_id, matches);
    employees.add(member.employee_id);
  }
  return { byWorkshop, employeeCount: employees.size };
}
