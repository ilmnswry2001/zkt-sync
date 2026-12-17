import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useDirectorySearch } from "@/hooks/use-directory-search";
const db = supabase as SupabaseClient;
type Bindings = {
  public: {
    Tables: Record<"punch_device_sites" | "published_plan_shifts", {
      Row: Record<string, string>;
      Insert: Record<string, string>;
      Update: never;
      Relationships: [];
    }>;
    Views: Record<never, never>;
    Functions: Record<never, never>;
  };
};
const labels: Record<string, string> = {
  pending: "حضور خارج الخطة بانتظار القرار",
  approved: "تم اعتماد الحضور",
  rejected: "لم يعتمد الحضور",
  unavailable: "الخطة غير متاحة للتحقق",
};
const stamp = (value: string) =>
  new Date(value).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" });
export function PunchNotice({ uid }: { uid: string }) {
  const notices = useQuery({
    queryKey: ["punch-notices", uid],
    enabled: !!uid,
    refetchInterval: 15000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("punch_notices")
        .select("review_id,stage,punch_reviews(work_day,first_punch,reason)")
        .eq("seen", false)
        .order("created_at")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const item = notices.data;
  if (!item) return null;
  const row = Array.isArray(item.punch_reviews) ? item.punch_reviews[0] : item.punch_reviews;
  return (
    <aside
      dir="rtl"
      role="status"
      className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3"
    >
      <span>
        {labels[item.stage]} · {row && stamp(row.first_punch)}{" "}
        {item.stage !== "pending" && row?.reason}
      </span>
      <Button
        variant="outline"
        onClick={async () => {
          const { error } = await db
            .from("punch_notices")
            .update({ seen: true })
            .eq("review_id", item.review_id)
            .eq("stage", item.stage);
          if (error) toast.error("تعذر تحديث الإشعار");
          else void notices.refetch();
        }}
      >
        قرأت الإشعار
      </Button>
    </aside>
  );
}

function BindPunchSource({ site, plan }: { site: string; plan?: string }) {
  const [kind, setKind] = useState("shifts");
  const [text, setText] = useState("");
  const search = useDirectorySearch(text);
  const shift = kind === "shifts";
  const table = shift ? "published_plan_shifts" : "punch_device_sites";
  const target = shift ? "plan_id" : "site_id";
  const source = shift ? "shift_id" : "device_id";
  const value = shift ? plan : site;
  const options = useQuery({
    queryKey: ["punch-bind", kind, value, search.term],
    enabled: !!value && !search.waiting,
    queryFn: async () => {
      const { data, error } = await db
        .from(kind)
        .select("id,name")
        .ilike("name", "%" + search.term + "%")
        .order("name")
        .limit(30);
      if (error) throw error;
      const result = await db
        .from(table)
        .select(source + "," + target)
        .in(
          source,
          data.map((d) => d.id),
        );
      if (result.error) throw result.error;
      return data.map((d) => ({
        ...d,
        linked: result.data.some((r: any) => r[source] === d.id && r[target] === value),
        taken: !shift && result.data.some((r: any) => r[source] === d.id && r[target] !== value),
      }));
    },
  });
  const bind = useMutation({
    mutationFn: async (d: { id: string; linked: boolean }) => {
      if (!value) throw Error("لا توجد خطة");
      const q = (db as SupabaseClient<Bindings>).from(table);
      const { error } = await (d.linked
        ? q.delete().eq(source, d.id).eq(target, value)
        : q.insert({ [target]: value, [source]: d.id }));
      if (error) throw error;
    },
    onSuccess: () => {
      void options.refetch();
      toast.success("تم تحديث الربط للبصمات الجديدة");
    },
    onError: () => toast.error("تعذر تعديل الربط"),
  });
  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <p>
        اربط الورديات المشمولة بالخطة، وأجهزة الموقع عندما تصل البصمة بلا موقع. التغييرات للبصمات
        الجديدة فقط.
      </p>
      <select
        className="rounded border bg-background p-2"
        value={kind}
        onChange={(e) => {
          setKind(e.target.value);
          setText("");
        }}
      >
        <option value="shifts">ورديات الخطة النهائية</option>
        <option value="devices">أجهزة الموقع</option>
      </select>
      <Input placeholder="بحث بالاسم" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex max-h-40 flex-wrap gap-2 overflow-auto">
        {!value
          ? labels.unavailable
          : options.isError
            ? "تعذر تحميل الربط"
            : options.isPending
              ? "جارٍ التحميل"
              : options.data.length
                ? options.data.map((d) => (
                    <Button
                      key={d.id}
                      disabled={d.taken || bind.isPending}
                      variant={d.linked ? "default" : "outline"}
                      onClick={() => {
                        if (confirm((d.linked ? "إلغاء الربط" : "تأكيد الربط") + " · " + d.name))
                          bind.mutate(d);
                      }}
                    >
                      {d.name} · {d.taken ? "مرتبط بموقع آخر" : d.linked ? "مرتبط" : "ربط"}
                    </Button>
                  ))
                : "لا توجد نتائج"}
      </div>
    </div>
  );
}

export function OutsidePlan({
  site,
  date,
  plan,
  uid,
}: {
  site: string;
  date: string;
  plan?: string;
  uid: string;
}) {
  const [page, setPage] = useState(0),
    [setup, setSetup] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const qc = useQueryClient();
  const rows = useQuery({
    queryKey: ["outside-plan", uid, site, date, page],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await db
        .from("punch_reviews")
        .select("*")
        .eq("site_id", site)
        .eq("work_day", date)
        .neq("state", "planned")
        .order("created_at", { ascending: false })
        .order("id")
        .range(page * 20, page * 20 + 20);
      if (error) throw error;
      if (!data.length) return [];
      const people = await supabase
        .from("employees")
        .select("id,employee_no,full_name")
        .in(
          "id",
          data.map((r) => r.employee_id),
        );
      if (people.error) throw people.error;
      const actors = data.filter((r) => r.actor).map((r) => r.actor);
      const profiles = actors.length
        ? await supabase.from("profiles").select("id,full_name").in("id", actors)
        : null;
      return data.map((r) => ({
        ...r,
        employee: people.data.find((e) => e.id === r.employee_id),
        by: profiles?.data?.find((p) => p.id === r.actor)?.full_name || r.actor,
      }));
    },
  });
  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await db.rpc("decide_plan_punch", {
        p_id: id,
        p_approve: approve,
        p_reason: reasons[id]?.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("تم تسجيل القرار وإشعار الموظف");
      for (const key of [
        "outside-plan",
        "monthly",
        "payroll",
        "plan-biometric-match",
        "punch-notices",
      ])
        void qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">حضور خارج الخطة</h3>
        <Button variant="outline" onClick={() => setSetup(!setup)}>
          ربط الورديات والأجهزة
        </Button>
      </div>
      {setup && <BindPunchSource site={site} plan={plan} />}
      {!plan && <p>{labels.unavailable}</p>}
      {rows.isError ? (
        <p role="alert">تعذّر تحميل الحالات</p>
      ) : rows.isPending ? (
        "جارٍ التحميل…"
      ) : !rows.data.length ? (
        "لا توجد حالات في هذا الموقع والتاريخ"
      ) : (
        rows.data.slice(0, 20).map((r) => (
          <div key={r.id} className="grid gap-2 border-t pt-3">
            <strong>
              {r.employee?.full_name} · {r.employee?.employee_no} · {labels[r.state]}
            </strong>
            <p>
              أول بصمة {stamp(r.first_punch)} · الوردية{" "}
              <bdi>
                {r.starts?.slice(0, 5)} – {r.ends?.slice(0, 5)}
              </bdi>
            </p>
            {r.state === "pending" ? (
              <div className="flex flex-wrap gap-2">
                <Input
                  placeholder="سبب القرار الإلزامي"
                  maxLength={500}
                  value={reasons[r.id] ?? ""}
                  onChange={(e) => setReasons({ ...reasons, [r.id]: e.target.value })}
                />
                {[true, false].map((approve) => (
                  <Button
                    key={String(approve)}
                    disabled={!reasons[r.id]?.trim() || decide.isPending}
                    variant={approve ? "default" : "outline"}
                    onClick={() => decide.mutate({ id: r.id, approve })}
                  >
                    {approve ? "اعتماد" : "عدم اعتماد"}
                  </Button>
                ))}
              </div>
            ) : (
              r.actor && (
                <p>
                  {r.by} · {stamp(r.decided_at)} · {r.reason}
                </p>
              )
            )}
          </div>
        ))
      )}
      <div className="flex gap-2">
        <Button disabled={!page} onClick={() => setPage(page - 1)}>
          السابق
        </Button>
        <Button disabled={(rows.data?.length ?? 0) <= 20} onClick={() => setPage(page + 1)}>
          التالي
        </Button>
      </div>
    </section>
  );
}
