export const canUseStaffDispatch = (roles: string[]) =>
  roles.some(role => ["admin", "hr", "supervisor", "planning_officer", "site_admin"].includes(role));

// null inherits the role defaults. A saved list replaces them, including role shortcuts.
export function pageScope(roles: string[], saved: string[] | null) {
  if (roles.includes("admin")) return null;
  if (saved?.length) return saved;
  const has = (...keys: string[]) => keys.some(key => roles.includes(key));
  if (has("engineer")) return [
    "/official-letters", "/planning", "/requests",
    ...(canUseStaffDispatch(roles) ? ["/staff-dispatch"] : []),
    ...(has("hr", "security_guard", "site_admin") ? ["/vehicle-tracking"] : []),
  ];
  if (roles.length === 1 && has("security_guard")) return ["/vehicle-tracking","/official-letters"];
  if (has("planning_officer", "warehouse_keeper", "procurement_officer") &&
      !has("hr", "supervisor", "department_manager", "site_admin")) {
    return [
      "/official-letters", "/planning", "/requests",
      ...(has("planning_officer") ? ["/staff-dispatch"] : []),
      ...(has("warehouse_keeper") ? ["/warehouses"] : []),
      ...(has("procurement_officer") ? ["/procurement"] : []),
      ...(has("security_guard") ? ["/vehicle-tracking"] : []),
    ];
  }
  return null;
}

export function includesPage(scope: string[] | null, path: string) {
  return scope === null || scope.includes(path) ||
    (path === "/project-plans" && scope.includes("/planning"));
}

export function matchesPage(page: string, path: string) {
  return path === page || path.startsWith(page + "/") ||
    (page === "/planning" && path === "/project-plans");
}

export type PageContext = {
  roles: string[];
  isCompanyManager?: boolean;
  hasLinkedEmployee?: boolean;
  planningMember?: boolean;
};

export function eligiblePage(item: { to: string; access?: string }, context: PageContext) {
  const { roles, isCompanyManager, hasLinkedEmployee, planningMember } = context;
  const has = (...keys: string[]) => keys.some(key => roles.includes(key));
  if (has("admin")) return true;
  if (item.to === "/planning") return true;
  if (item.to === "/projects" && planningMember) return true;
  if (item.to === "/vehicle-tracking") return has("hr", "site_admin", "security_guard");
  if (item.to === "/staff-dispatch") return canUseStaffDispatch(roles);
  const management = !!isCompanyManager || has("hr");
  switch (item.access) {
    case undefined: return true;
    case "admin": return false;
    case "hr": return has("hr");
    case "mobileSync": return has("hr", "supervisor", "site_admin");
    case "leave": return management || !!hasLinkedEmployee || has("department_manager", "data_entry");
    case "finance": return management || has("accountant");
    case "executive": return !!isCompanyManager;
    case "command": return management || has("supervisor", "data_entry");
    case "planning": return management || has("supervisor", "department_manager", "planning_officer", "engineer", "site_admin");
    case "procurement": return !!isCompanyManager || has("procurement_officer");
    case "requests": return management || has("supervisor", "department_manager", "engineer", "site_admin", "planning_officer", "warehouse_keeper", "procurement_officer");
    case "maintenance": return has("maintenance_manager", "maintenance_admin");
    default: return false;
  }
}
