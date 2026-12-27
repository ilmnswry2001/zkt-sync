import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Grid, OperationsPage, Preview } from "./OperationsSheet";
import { todayInBaghdad } from "@/lib/date-time";
import { toast } from "sonner";

function Lookup({
  course = false,
  choose,
}: {
  course?: boolean;
  choose: (item: { id: string; name: string }) => void;
}) {
  const [word, set] = useState("");
  const q = useDirectorySearch(word);
  const rows = useQuery({
    queryKey: ["assignment-lookup", course, q.term],
    enabled: q.valid && !q.waiting,
    gcTime: 0,
    queryFn: async () => {
      const result = course
        ? await supabase
            .from("training_course_types")
            .select("id,name:name_ar")
            .eq("is_active", true)
            .ilike("name_ar", "%" + q.term + "%")
            .order("name_ar")
            .limit(15)
        : await supabase
            .from("report_catalog_items")
            .select("id,name")
            .eq("kind", "worker_specialty")
            .eq("is_archived", false)
            .ilike("name", "%" + q.term + "%")
            .order("name")
            .limit(15);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return (
    <div>
      <Input
        aria-label={course ? "بحث الشهادة" : "بحث التخصص"}
        placeholder={course ? "ابحث عن دورة إلزامية" : "ابحث عن التخصص"}
        value={word}
        onChange={(e) => set(e.target.value)}
      />
      {q.valid && !q.waiting && (
        <div className="mt-2 grid gap-1">
          {rows.isError
            ? "تعذر البحث"
            : rows.isPending
              ? "جارٍ البحث…"
              : !rows.data.length
                ? "لا نتائج"
                : rows.data.map((i) => (
                    <Button
                      variant="outline"
                      className="h-auto whitespace-normal"
                      key={i.id}
                      onClick={() => {
                        choose(i);
                        set("");
                      }}
                    >
                      {i.name}
                    </Button>
                  ))}
        </div>
      )}
    </div>
  );
}
export function RequiredCourses() {
  const [specialty, set] = useState<{ id: string; name: string }>();
  const rules = useQuery({
    queryKey: ["required-courses", specialty?.id],
    enabled: !!specialty,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("plan_required_courses")
        .select("course_type_id,created_at,training_course_types(name_ar)")
        .eq("specialty_id", specialty!.id)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const add = useMutation({
    mutationFn: async (item: { id: string; name: string }) => {
      const { error } = await supabase
        .from("plan_required_courses")
        .insert({ specialty_id: specialty!.id, course_type_id: item.id });
      if (error) throw error;
    },
    onSuccess: () => {
      void rules.refetch();
      toast.success("تم ربط المؤهل");
    },
    onError: () => toast.error("تعذر الربط. تحقق من الصلاحية وعدم التكرار"),
  });
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5" dir="rtl">
      <h2 className="text-xl font-bold">مؤهلات التكليف</h2>
      <p className="rounded-xl border-s-4 border-amber-500 bg-amber-500/10 p-3">
        الربط إلزامي عند التكليف. يجب إثبات تاريخ الإصدار والانتهاء يوم الوردية. لا يمكن إلغاء الربط
        من هنا.
      </p>
      <Lookup choose={set} />
      {specialty && (
        <div className="space-y-3">
          <h3 className="text-lg font-bold text-primary">{specialty.name}</h3>
          {rules.isError ? (
            "تعذر تحميل الشروط"
          ) : rules.isPending ? (
            "جارٍ التحميل…"
          ) : (
            <>
              {rules.data.length ? (
                <>
                  <ul>
                    {rules.data.map((r) => (
                      <li key={r.course_type_id} className="border-b py-2">
                        {r.training_course_types?.name_ar ?? "غير متاح"} ·{" "}
                        <bdi>{r.created_at.slice(0, 10)}</bdi>
                      </li>
                    ))}
                  </ul>
                  <Preview title="طباعة متطلبات التخصص">
                    <OperationsPage
                      title="مؤهلات التكليف"
                      subject={specialty.name}
                      date={todayInBaghdad()}
                      status="شروط إلزامية"
                      metrics={[["الشهادات", rules.data.length]]}
                    >
                      <Grid
                        title="المؤهلات المطلوبة"
                        columns={["الدورة", "تاريخ الربط UTC"]}
                        rows={rules.data.map((r) => [
                          r.training_course_types?.name_ar,
                          r.created_at.slice(0, 10),
                        ])}
                      />
                    </OperationsPage>
                  </Preview>
                </>
              ) : (
                <p>لا تظهر شروط لهذا التخصص</p>
              )}
              {!add.isPending && (
                <Lookup
                  course
                  choose={(c) => {
                    if (confirm("إلزام " + specialty.name + " بشهادة " + c.name + "؟"))
                      add.mutate(c);
                  }}
                />
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
