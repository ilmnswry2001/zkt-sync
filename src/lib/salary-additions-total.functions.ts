import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const salaryAdditionsTotal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    bonusesOnly: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context: { supabase, userId } }) => {
    // Match the wages route and keep every query under the caller's RLS.
    const roles = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (roles.error) throw roles.error;
    if (!roles.data.some(({ role }) => role === "admin" || role === "hr" || role === "accountant")) {
      const ceo = await supabase.from("form_role_assignments").select("role")
        .eq("user_id", userId).eq("role", "ceo").limit(1);
      if (ceo.error || !ceo.data?.length) throw new Error("غير مصرح بعرض الأجور");
    }
    let amount = 0;
    for (let offset = 0; ; ) {
      let query = supabase.from("salary_additions").select("amount", { count: "exact" })
        .eq("month", data.month + "-01");
      if (data.bonusesOnly) query = query.eq("kind", "bonus");
      const { data: rows, count, error } = await query.order("id").range(offset, offset + 499);
      if (error) throw error;
      for (const row of rows) amount += Number(row.amount);
      offset += rows.length;
      if (count == null || (!rows.length && offset < count)) throw new Error("تعذر التحقق من المجموع");
      if (offset >= count) return amount;
    }
  });
