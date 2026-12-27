import { supabase } from "@/integrations/supabase/client";
import type { AssignedStaffEmployee } from "./planning-staff";

export function planEmployeeDirectoryOptions(search: string, specialty: string) {
  return {
    queryKey: ["plan-employee-directory", search, specialty],
    staleTime: 60_000,
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<AssignedStaffEmployee[]> => {
      const directory = () =>
        supabase
          .from("employees")
          .select("id, full_name, employee_no, phone1, position, department_name");
      const load = async (query: ReturnType<typeof directory>) => {
        const { data, error } = await query
          .order("full_name")
          .order("id")
          .limit(50)
          .abortSignal(signal);
        if (error) throw error;
        return data.map(({ phone1, ...employee }) => ({ ...employee, phone: phone1 }));
      };
      if (search) {
        let query = directory();
        for (const term of search.split(" ")) {
          query = query.or(
            `full_name.ilike.%${term}%,employee_no.ilike.%${term}%,position.ilike.%${term}%,department_name.ilike.%${term}%`,
          );
        }
        return load(query);
      }
      // Keep every request bounded, even for an uncommon specialty.
      const target = specialty.trim();
      if (!target) return load(directory());
      const exact = await load(directory().eq("position", target));
      if (exact.length === 50) return exact;
      const byId = new Map(exact.map((employee) => [employee.id, employee]));
      const pattern = "%" + target.replace(/[\\%_]/g, "\\$&") + "%";
      for (const employee of await load(directory().ilike("position", pattern))) {
        byId.set(employee.id, employee);
        if (byId.size === 50) break;
      }
      if (byId.size < 50) {
        for (const employee of await load(directory())) {
          byId.set(employee.id, employee);
          if (byId.size === 50) break;
        }
      }
      return [...byId.values()];
    },
  };
}
