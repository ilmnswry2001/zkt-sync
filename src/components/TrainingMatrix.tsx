import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { certificationDb as db } from "@/lib/certification-center";
import { todayInBaghdad } from "@/lib/date-time";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DocumentPrintPreview } from "./DocumentPrintPreview";
import { OfficialSheet } from "./OfficialSheet";

type Person = {
  id: string;
  full_name: string;
  employee_no: string;
  department_name: string | null;
};
type Course = { id: string; name_ar: string };
type RecordRow = {
  employee_id: string;
  course_type_id: string;
  status: string;
  expiry_date: string | null;
};
const states: Record<string, string> = {
  active: "سارية",
  expired: "منتهية",
  expiring_soon: "تنتهي قريباً",
  undated: "بلا تاريخ",
};
const colors: Record<string, string> = {
  active: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/40",
  expired: "bg-red-500/10 text-red-800 dark:text-red-300 border-red-500/40",
  expiring_soon: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/40",
  conflict: "bg-orange-500/10 text-orange-800 dark:text-orange-300 border-orange-500/40",
};
const pattern = (v: string) => "%" + v.replace(/[\\%_]/g, "\\$&") + "%";

async function readMatrix(
  person: string,
  course: string,
  page: number,
  column: number,
  active: boolean,
) {
  let staff = db
    .from("employees")
    .select("id,full_name,employee_no,department_name", { count: "exact" });
  if (active) staff = staff.eq("status", "active");
  if (person) staff = staff.ilike("full_name", pattern(person));
  const employees = await staff
    .order("full_name")
    .order("id")
    .range(page * 10, page * 10 + 9)
    .returns<Person[]>();
  if (employees.error) throw employees.error;
  let catalog = db
    .from("training_course_types")
    .select("id,name_ar", { count: "exact" })
    .eq("is_active", true);
  if (course) catalog = catalog.ilike("name_ar", pattern(course));
  const courses = await catalog
    .order("name_ar")
    .order("id")
    .range(column * 4, column * 4 + 3)
    .returns<Course[]>();
  if (courses.error) throw courses.error;
  const cells = new Map<string, RecordRow[]>();
  if (employees.data.length && courses.data.length) {
    for (let offset = 0; ;) {
      const result = await db
        .from("certificate_register")
        .select("employee_id,course_type_id,status,expiry_date", { count: "exact" })
        .in(
          "employee_id",
          employees.data.map((e) => e.id),
        )
        .in(
          "course_type_id",
          courses.data.map((c) => c.id),
        )
        .neq("status", "superseded")
        .order("id")
        .range(offset, offset + 199)
        .returns<RecordRow[]>();
      if (result.error) throw result.error;
      for (const row of result.data) {
        const key = row.employee_id + ":" + row.course_type_id;
        cells.set(key, [...(cells.get(key) ?? []), row]);
      }
      offset += result.data.length;
      if (result.count == null || (!result.data.length && offset < result.count))
        throw new Error("قراءة غير مكتملة");
      if (offset >= result.count) break;
    }
  }
  return {
    people: employees.data,
    courses: courses.data,
    staffCount: employees.count ?? 0,
    courseCount: courses.count ?? 0,
    cells,
  };
}

export function TrainingMatrix({ userId }: { userId: string }) {
  const [person, setPerson] = useState(""),
    [course, setCourse] = useState("");
  const [page, setPage] = useState(0),
    [column, setColumn] = useState(0);
  const [active, setActive] = useState(true),
    [print, setPrint] = useState(false);
  const name = useDebouncedValue(person.trim()),
    type = useDebouncedValue(course.trim());
  const pending = name !== person.trim() || type !== course.trim();
  const query = useQuery({
    queryKey: ["training-matrix", userId, name, type, page, column, active, todayInBaghdad()],
    queryFn: () => readMatrix(name, type, page, column, active),
    enabled: !pending,
  });
  const data = query.data;
  function table(paper: boolean) {
    if (!data) return null;
    return (
      <table
        className={paper ? "grid-report" : "w-full min-w-[720px] table-fixed text-sm text-center"}
      >
        <thead>
          <tr className="bg-muted">
            {["الموظف", ...data.courses.map((c) => c.name_ar)].map((label, i) => (
              <th
                key={i}
                scope="col"
                className={i ? "p-3 break-words" : "sticky start-0 bg-muted p-3 w-48 text-start"}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.people.map((e) => (
            <tr key={e.id} className="border-t hover:bg-muted/30">
              <td data-label="الموظف" className="sticky start-0 bg-card p-3 text-start break-words">
                <strong>{e.full_name}</strong>
                <br />
                <small>
                  {e.employee_no} · {e.department_name || "—"}
                </small>
              </td>
              {data.courses.map((c) => {
                const records = data.cells.get(e.id + ":" + c.id) ?? [];
                const status = records.length > 1 ? "conflict" : records[0]?.status;
                const label = !status
                  ? "لا سجل ظاهر"
                  : status === "conflict"
                    ? "تحتاج تدقيق (" + records.length + ")"
                    : (states[status] ?? "للمراجعة");
                return (
                  <td key={c.id} data-label={c.name_ar} className="p-2">
                    <span
                      className={
                        "inline-block rounded-full border px-2 py-1 text-xs font-semibold " +
                        (colors[status] ?? "bg-muted text-muted-foreground")
                      }
                    >
                      {label}
                    </span>
                    {records.length === 1 && records[0].expiry_date && (
                      <div className="mt-1 text-xs tabular-nums">
                        <bdi>{records[0].expiry_date}</bdi>
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <section className="min-w-0 space-y-4 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">مصفوفة التدريب</h2>
          <p className="text-sm text-muted-foreground">
            الشهادات الحالية للدورات النشطة حسب صلاحيتك. غياب السجل لا يعني أن الدورة إلزامية.
          </p>
        </div>
        <Button
          disabled={
            pending ||
            query.isFetching ||
            query.isError ||
            !data?.people.length ||
            !data.courses.length
          }
          onClick={() => setPrint(true)}
        >
          معاينة الصفحة
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          placeholder="بحث باسم الموظف"
          aria-label="اسم الموظف"
          value={person}
          onChange={(e) => {
            setPage(0);
            setPerson(e.target.value);
          }}
        />
        <Input
          placeholder="بحث بالدورة"
          aria-label="اسم الدورة"
          value={course}
          onChange={(e) => {
            setColumn(0);
            setCourse(e.target.value);
          }}
        />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => {
              setPage(0);
              setActive(e.target.checked);
            }}
          />{" "}
          الموظفون النشطون فقط
        </label>
      </div>
      {pending || query.isLoading ? (
        <p role="status">جارٍ تحميل المصفوفة…</p>
      ) : query.isError || !data ? (
        <p role="alert">
          تعذرت قراءة المصفوفة <Button onClick={() => query.refetch()}>إعادة المحاولة</Button>
        </p>
      ) : (
        <>
          <div className="flex flex-wrap justify-between gap-3">
            {[
              [page, 10, data.staffCount],
              [column, 4, data.courseCount],
            ].map(([index, size, count], i) => {
              const change = i ? setColumn : setPage;
              const label = i ? "الدورات" : "الموظفون";
              return (
                <div key={label} className="flex items-center gap-2 text-sm">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!index}
                    onClick={() => change(index - 1)}
                  >
                    السابق
                  </Button>
                  {label} · {count ? index * size + 1 : 0}–{Math.min((index + 1) * size, count)} من{" "}
                  {count}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={(index + 1) * size >= count}
                    onClick={() => change(index + 1)}
                  >
                    التالي
                  </Button>
                </div>
              );
            })}
          </div>
          {!data.people.length || !data.courses.length ? (
            <p>لا توجد نتائج مطابقة.</p>
          ) : (
            <div dir="rtl" tabIndex={0} className="overflow-auto rounded-xl border">
              {table(false)}
            </div>
          )}
          {print && (
            <DocumentPrintPreview title="مصفوفة التدريب" count={1} onClose={() => setPrint(false)}>
              <OfficialSheet
                title="مصفوفة التدريب · كشف الصفحة الحالية"
                date={todayInBaghdad()}
                signatures={["مسؤول التدريب", "الموارد البشرية"]}
              >
                {table(true)}
                <small>
                  التاريخ هو انتهاء الشهادة. لا سجل ظاهر تعني عدم وجود شهادة ظاهرة ضمن صلاحيات
                  العرض.
                </small>
              </OfficialSheet>
            </DocumentPrintPreview>
          )}
        </>
      )}
    </section>
  );
}
