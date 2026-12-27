import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BriefcaseBusiness, Search, FilePlus2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { todayInBaghdad } from "@/lib/date-time";
import { OperationsPage, Preview } from "@/components/OperationsSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

type Person = {
  id: string;
  full_name: string;
  employee_no: string;
  position: string | null;
  department_name: string | null;
};
const parts = [
  ["purpose", "الهدف من الوظيفة", 800],
  ["duties", "المهام والمسؤوليات", 4000],
  ["authority", "حدود الصلاحية", 1500],
  ["requirements", "المؤهلات المطلوبة", 1500],
] as const;
type Version = Record<(typeof parts)[number][0], string> & {
  version: number;
  effective: string;
  employee_name: string;
  employee_number: string | null;
  position: string;
  department: string | null;
  supervisor: string;
};
export function JobProfiles({ userId }: { userId: string }) {
  const [search, setSearch] = useState(""),
    [person, select] = useState<Person | null>(null);
  const lookup = useDirectorySearch(search);
  const people = useQuery({
    queryKey: ["employees", "job-lookup", userId, lookup.term],
    enabled: !person && lookup.valid && !lookup.waiting,
    queryFn: async ({ signal }) => {
      const term = "%" + lookup.term + "%";
      const { data, error } = await supabase
        .from("employees")
        .select("id,full_name,employee_no,position,department_name")
        .or("full_name.ilike." + term + ",employee_no.ilike." + term)
        .order("full_name")
        .limit(20)
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  return (
    <section dir="rtl" className="space-y-4">
      <div className="rounded-2xl border bg-gradient-to-l from-primary/10 to-card p-5">
        <div className="flex items-center gap-3">
          <BriefcaseBusiness className="size-7 text-primary" />
          <h2 className="text-xl font-bold">بطاقات الوصف الوظيفي</h2>
        </div>
        <p className="my-3 text-sm text-muted-foreground">
          اختر الموظف لعرض إصدارات وصفه الوظيفي. يُحفظ المسمى والقسم كما كانا عند إصدار البطاقة.
        </p>
        {person ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b>
              {person.full_name} · {person.employee_no}
            </b>
            <Button variant="outline" onClick={() => select(null)}>
              تغيير الموظف
            </Button>
          </div>
        ) : (
          <>
            <div className="relative max-w-xl">
              <Search className="absolute right-3 top-3 size-4" />
              <Input
                aria-label="بحث الموظفين"
                className="bg-background pr-10"
                placeholder="ابحث بالاسم أو الرقم الوظيفي"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              {!lookup.valid
                ? "اكتب حرفين على الأقل"
                : lookup.waiting || people.isPending
                  ? "جارٍ البحث…"
                  : people.isError
                    ? "تعذر البحث"
                    : people.data.length
                      ? people.data.map((p) => (
                          <button
                            key={p.id}
                            className="rounded-xl border bg-card p-3 text-start hover:border-primary"
                            onClick={() => select(p)}
                          >
                            <b>
                              {p.full_name} · {p.employee_no}
                            </b>
                            <div>
                              {p.position || "بلا مسمى"} · {p.department_name || "—"}
                            </div>
                          </button>
                        ))
                      : "لا توجد نتائج"}
            </div>
          </>
        )}
      </div>
      {person && <Versions key={person.id} person={person} userId={userId} />}
    </section>
  );
}
function Versions({ person, userId }: { person: Person; userId: string }) {
  const qc = useQueryClient(),
    [offset, setOffset] = useState(0),
    [draft, setDraft] = useState<Version | null | undefined>(undefined);
  const key = ["employees", "job-profiles", userId, person.id];
  const versions = useQuery({
    queryKey: [...key, offset],
    queryFn: async ({ signal }) => {
      const { data, error } = await (supabase as any)
        .from("employee_job_profiles")
        .select("*")
        .eq("employee_id", person.id)
        .order("version", { ascending: false })
        .range(offset, offset + 1)
        .abortSignal(signal);
      if (error) throw error;
      return data as Version[];
    },
  });
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const text = (name: string) => String(f.get(name) ?? "").trim();
      if (!text("purpose") || !text("duties")) throw Error("أدخل الهدف والمسؤوليات");
      const { error } = await (supabase as any)
        .from("employee_job_profiles")
        .insert({
          employee_id: person.id,
          version: (draft?.version ?? 0) + 1,
          effective: text("effective"),
          supervisor: text("supervisor"),
          ...Object.fromEntries(parts.map(([k]) => [k, text(k)])),
        })
        .select("version")
        .single();
      if (error)
        throw Error(
          error.code === "23505" || error.code === "P0001"
            ? "تغيّر الإصدار أو بيانات الوظيفة. ارجع للسجل وحدّث البيانات."
            : "تعذر الحفظ. تحقق من الصلاحية والبيانات.",
        );
    },
    onSuccess: () => {
      setDraft(undefined);
      qc.invalidateQueries({ queryKey: key });
      toast.success("تم حفظ إصدار الوصف الوظيفي");
    },
    onError: () => qc.invalidateQueries({ queryKey: key }),
  });
  if (draft !== undefined)
    return (
      <form
        className="space-y-4 rounded-xl border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending) save.mutate(new FormData(e.currentTarget));
        }}
      >
        <h3 className="font-bold">
          {person.position} · {person.department_name || "—"} · إصدار {(draft?.version ?? 0) + 1}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            ساري من
            <Input
              type="date"
              name="effective"
              required
              min={draft?.effective}
              defaultValue={
                draft?.effective && draft.effective > todayInBaghdad()
                  ? draft.effective
                  : todayInBaghdad()
              }
            />
          </label>
          <label>
            المرجع الإداري
            <Input name="supervisor" maxLength={160} defaultValue={draft?.supervisor} />
          </label>
        </div>
        {parts.map(([k, label, max], i) => (
          <label className="block text-sm font-semibold" key={k}>
            {label}
            {i < 2 ? " *" : ""}
            <textarea
              className="mt-2 w-full rounded-lg border bg-background p-3 font-normal"
              name={k}
              rows={i === 1 ? 5 : 2}
              required={i < 2}
              maxLength={max}
              defaultValue={draft?.[k]}
            />
          </label>
        ))}
        {save.isError && <p role="alert">{save.error.message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={save.isPending}>حفظ إصدار جديد</Button>
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => setDraft(undefined)}
          >
            إلغاء
          </Button>
        </div>
      </form>
    );
  if (versions.isPending) return <p role="status">جارٍ تحميل الإصدارات…</p>;
  if (versions.isError)
    return (
      <p role="alert">
        تعذر فتح السجل. تحقق من تفعيل وصف الوظائف وصلاحية شؤون الموظفين.{" "}
        <Button variant="outline" onClick={() => versions.refetch()}>
          إعادة المحاولة
        </Button>
      </p>
    );
  const v = versions.data[0];
  return (
    <div className="space-y-4 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        {offset === 0 &&
          (person.position?.trim() ? (
            <Button
              onClick={() => {
                save.reset();
                setDraft(v ?? null);
              }}
            >
              <FilePlus2 className="size-4" />
              {v ? "إصدار جديد" : "إنشاء الوصف"}
            </Button>
          ) : (
            <p>أكمل المسمى الوظيفي في ملف الموظف أولاً.</p>
          ))}
        {v && (
          <Preview title="طباعة الوصف الوظيفي">
            <OperationsPage
              title="بطاقة الوصف الوظيفي"
              subject={v.position}
              date={v.effective}
              code={"إصدار " + v.version}
              status={v.effective > todayInBaghdad() ? "سريان مستقبلي" : "نسخة محفوظة"}
              metrics={[
                ["الموظف", v.employee_name],
                ["الرقم الوظيفي", v.employee_number],
                ["القسم", v.department],
                ["المرجع الإداري", v.supervisor || "—"],
              ]}
              signatures={["الموظف", "رئيس القسم", "الموارد البشرية"]}
            >
              <p>
                تاريخ بدء السريان · <bdi>{v.effective}</bdi>
              </p>
              {parts.map(([k, label], i) => (
                <section key={k}>
                  <h3
                    style={{
                      background: "#e7eff2",
                      borderInlineStart: "4px solid #087970",
                      padding: 7,
                      breakAfter: "avoid",
                    }}
                  >
                    {i + 1} · {label}
                  </h3>
                  <p>{v[k] || "—"}</p>
                </section>
              ))}
            </OperationsPage>
          </Preview>
        )}
        <Button
          variant="outline"
          disabled={!versions.data[1]}
          onClick={() => setOffset(offset + 1)}
        >
          الأقدم
        </Button>
        <Button variant="outline" disabled={!offset} onClick={() => setOffset(offset - 1)}>
          الأحدث
        </Button>
      </div>
      {v ? (
        <>
          <div className="border-s-4 border-primary ps-3">
            <b>
              {v.position} · {v.department || "—"}
            </b>
            <p className="text-sm">
              إصدار {v.version} · بداية السريان {v.effective} · المرجع الإداري {v.supervisor || "—"}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {parts.map(([k, label]) => (
              <div key={k} className="min-w-0 rounded-xl border bg-muted/20 p-4">
                <h4 className="font-bold text-primary">{label}</h4>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-7 [overflow-wrap:anywhere]">
                  {v[k] || "—"}
                </p>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p>لم يُسجّل وصف وظيفي لهذا الموظف.</p>
      )}
    </div>
  );
}
