export type BiometricMatchResults = {
  presentIds: Set<string>;
  presentBySpecialty: Map<string, number>;
  totalPresent: number;
  totalPlanned: number;
};

export function summarizeBiometricMatch(
  employees: { id: string; specialty: string }[],
  punchedIds: ReadonlySet<string>,
): BiometricMatchResults {
  const unique = new Map(employees.map((employee) => [employee.id, employee]));
  const presentIds = new Set<string>();
  const presentBySpecialty = new Map<string, number>();
  for (const employee of unique.values()) {
    if (!punchedIds.has(employee.id)) continue;
    presentIds.add(employee.id);
    const specialty = employee.specialty.trim();
    presentBySpecialty.set(specialty, (presentBySpecialty.get(specialty) ?? 0) + 1);
  }
  return { presentIds, presentBySpecialty, totalPresent: presentIds.size, totalPlanned: unique.size };
}

export type SiteMatchState = "matched" | "other_site" | "unknown_site" | "no_punch";
export type SiteMatchPunch = { employee_id: string | null; device_id: string | null; is_suspicious: boolean | null };

/** Presentation-only comparison; never changes attendance or wage eligibility. */
export function reconcilePlanSite(
  plannedIds: readonly string[],
  punches: readonly SiteMatchPunch[],
  deviceSites: ReadonlyMap<string, readonly string[]>,
  siteId: string,
) {
  const planned = new Set(plannedIds);
  const sitesByEmployee = new Map<string, Set<string>>();
  const hasPunch = new Set<string>();
  for (const punch of punches) {
    if (!punch.employee_id || punch.is_suspicious) continue;
    hasPunch.add(punch.employee_id);
    const links = punch.device_id ? deviceSites.get(punch.device_id) ?? [] : [];
    // A shared/unmapped device cannot prove which site the employee attended.
    if (links.length !== 1) continue;
    const sites = sitesByEmployee.get(punch.employee_id) ?? new Set<string>();
    sites.add(links[0]!);
    sitesByEmployee.set(punch.employee_id, sites);
  }
  const states = new Map<string, SiteMatchState>();
  for (const id of planned) {
    const sites = sitesByEmployee.get(id);
    states.set(id, !hasPunch.has(id) ? "no_punch" : sites?.has(siteId) ? "matched" : sites?.size ? "other_site" : "unknown_site");
  }
  const outsidePlanIds = [...sitesByEmployee].filter(([id, sites]) => !planned.has(id) && sites.has(siteId)).map(([id]) => id);
  return { states, outsidePlanIds };
}
