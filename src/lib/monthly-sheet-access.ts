export function monthlySheetScope(roles: readonly string[], employeeId: string | null, departmentIds: readonly string[]) {
  if (roles.some(role => ["admin", "hr", "accountant"].includes(role))) return { unrestricted: true, employeeId: null, departmentIds: [] as string[] };
  return { unrestricted: false, employeeId, departmentIds: [...new Set(departmentIds)] };
}
