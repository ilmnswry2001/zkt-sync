import { ui } from "@/lib/ui-language";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SECTION_OPTIONS } from "@/components/AppLayout";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { eligiblePage, includesPage, pageScope } from "@/lib/account-pages";
import type { AccountDepartment } from "@/lib/account-access";

export function AccountScopeFields({
  departments,
  onDepartments,
  singleDepartment,
  sections,
  onSections,
  roles, accountId, email, customized, resetSections,
}: {
  departments: AccountDepartment[];
  onDepartments: (next: AccountDepartment[]) => void;
  singleDepartment: boolean;
  sections: string[];
  onSections: (next: string[]) => void;
  roles: string[];
  accountId?: string;
  email: string;
  customized: boolean;
  resetSections: () => void;
}) {
  const [departmentSearch, setDepartmentSearch] = useState("");
  const [sectionSearch, setSectionSearch] = useState("");
  const { term, waiting } = useDirectorySearch(departmentSearch);
  const options = useQuery({
    queryKey: ["accounts", "departments", term],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .ilike("name", `%${term}%`)
        .order("name")
        .limit(50)
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const fixedScope = roles.includes("admin");
  const departmentIds = departments.map(d => d.id);
  const context = useQuery({
    queryKey: ["accounts", "page-context", accountId, email, departmentIds],
    enabled: !fixedScope,
    queryFn: async ({ signal }) => {
      const [ceo, employee] = await Promise.all([
        accountId ? supabase.from("form_role_assignments").select("role").eq("user_id", accountId)
          .eq("role", "ceo").limit(1).abortSignal(signal) : null,
        email ? supabase.from("employees").select("department_id").eq("status", "active")
          .ilike("email", email.trim().replace(/[\%_]/g, "\$&")).limit(2).abortSignal(signal) : null,
      ]);
      if (ceo?.error || employee?.error) throw ceo?.error ?? employee?.error;
      const hasLinkedEmployee = employee?.data?.length === 1;
      const linkedDepartment = hasLinkedEmployee && employee?.data?.[0]?.department_id;
      const ids = linkedDepartment ? [...departmentIds, linkedDepartment] : departmentIds;
      const conditions = [
        ...(accountId ? ["manager_user_id.eq." + accountId] : []),
        ...(ids.length ? ["id.in.(" + ids.join(",") + ")"] : []),
      ];
      const planning = conditions.length ? await supabase.from("departments").select("id")
        .eq("is_planning_department" as never, true).or(conditions.join(",")).limit(1).abortSignal(signal) : null;
      if (planning?.error) throw planning.error;
      return { hasLinkedEmployee, isCompanyManager: !!ceo?.data?.length, planningMember: !!planning?.data?.length };
    },
  });
  const defaults = pageScope(roles, null);
  const sectionOptions = SECTION_OPTIONS.map(item => ({
    ...item, eligible: eligiblePage(item, { roles, ...context.data }),
  }));
  const selected = customized && !fixedScope ? sections : sectionOptions
    .filter(item => item.eligible && (roles.length || context.data?.isCompanyManager) && includesPage(defaults, item.to))
    .map(item => item.to);
  const count = sectionOptions.filter(item => item.eligible && selected.includes(item.to)).length;
  const visibleSections = sectionOptions.filter(({ label }) =>
    label.toLowerCase().includes(sectionSearch.trim().toLowerCase()),
  );
  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex items-center gap-2">
          <Building2 className="size-4 text-primary" />
          <Label htmlFor="account-departments-search">{ui("نطاق الأقسام")}</Label>
        </div>
        <p className="text-sm text-muted-foreground">
          {singleDepartment
            ? ui("اختر قسماً واحداً لحساب مدير القسم.")
            : ui("عيّن الأقسام التي تنطبق عليها صلاحيات الدور.")}
        </p>
        {!!departments.length && (
          <div className="flex flex-wrap gap-2">
            {departments.map((department) => (
              <Badge variant="secondary" key={department.id} className="gap-1 whitespace-normal">
                {department.name}
                <button
                  type="button"
                  onClick={() =>
                    onDepartments(departments.filter((item) => item.id !== department.id))
                  }
                  aria-label={(ui("إزالة قسم ") + (department.name))}
                  className="rounded p-0.5 hover:bg-background"
                >
                  <X className="size-3.5" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <Input
          id="account-departments-search"
          value={departmentSearch}
          onChange={(event) => setDepartmentSearch(event.target.value)}
          placeholder={ui("ابحث باسم القسم")}
        />
        {waiting || options.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">{ui("جارٍ تحميل الأقسام…")}</p>
        ) : options.isError ? (
          <Button type="button" variant="outline" onClick={() => void options.refetch()}>{ui("تعذر تحميل الأقسام · إعادة المحاولة")}</Button>
        ) : (
          <div className="grid max-h-40 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
            {(options.data ?? []).map((department) => (
              <label
                key={department.id}
                className="flex items-start gap-2 rounded-md p-2 text-sm hover:bg-muted"
              >
                <Checkbox
                  checked={departments.some((item) => item.id === department.id)}
                  onCheckedChange={(checked) =>
                    onDepartments(
                      checked === true
                        ? singleDepartment
                          ? [department]
                          : [...departments, department]
                        : departments.filter((item) => item.id !== department.id),
                    )
                  }
                />
                {department.name}
              </label>
            ))}
            {!options.data?.length && (
              <p className="p-2 text-sm text-muted-foreground">{ui("لا يوجد قسم مطابق.")}</p>
            )}
          </div>
        )}
        {options.data?.length === 50 && (
          <p className="text-xs text-muted-foreground">{ui("تُعرض أول ٥٠ نتيجة. اكتب اسم القسم لتضييق البحث.")}</p>
        )}
      </section>
      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="account-section-search">{ui("صفحات النظام")}</Label>
          <Badge variant="outline">{customized && !fixedScope ? "مخصص" : "حسب الدور"} · {count} صفحة</Badge>
        </div>
        <p className="text-sm leading-6 text-muted-foreground">
          {fixedScope ? "مدير النظام يستطيع فتح جميع الصفحات." :
            "تظهر للحساب الصفحات المحددة فقط. الصفحات المقفلة تتطلب صلاحية إضافية، وتبقى صلاحيات البيانات والإجراءات حسب الدور."}
        </p>
        {!fixedScope && context.isError && <p role="alert">تعذّر التحقق من ارتباط الموظف أو التخطيط. <Button type="button" variant="link" onClick={() => void context.refetch()}>إعادة المحاولة</Button></p>}
        {!fixedScope && context.isPending && <p role="status">جارٍ حساب صفحات الحساب…</p>}
        <div className="relative">
          <Search
            className="absolute start-3 top-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="account-section-search"
            className="ps-9"
            value={sectionSearch}
            onChange={(event) => setSectionSearch(event.target.value)}
            placeholder={ui("ابحث باسم الصفحة")}
          />
        </div>
        <div className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
          {visibleSections.map((section) => (
            <label
              key={section.to}
              className="flex items-start gap-2 rounded-md p-2 text-sm hover:bg-muted"
            >
              <Checkbox
                checked={section.eligible && selected.includes(section.to)}
                disabled={fixedScope || !section.eligible || !context.isSuccess}
                onCheckedChange={(checked) =>
                  onSections(
                    checked === true
                      ? [...selected.filter(path => path !== section.to), section.to]
                      : selected.filter((path) => path !== section.to),
                  )
                }
              />
              {ui(section.label)}{!section.eligible && <span className="text-xs text-muted-foreground">يتطلب صلاحية</span>}
            </label>
          ))}
          {!visibleSections.length && (
            <p className="p-2 text-sm text-muted-foreground">{ui("لا توجد صفحة مطابقة.")}</p>
          )}
        </div>
        {!fixedScope && <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onSections([])}>إلغاء تحديد الكل</Button>
          <Button type="button" variant="outline" size="sm" onClick={resetSections}>{ui("العودة إلى صفحات الدور")}</Button>
        </div>}
      </section>
    </div>
  );
}
