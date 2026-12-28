import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Printer, RefreshCw, FileSpreadsheet, Clock3 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { loadAllRows } from "@/lib/monthly-report";
import { classify, clock, shifts, type Punch, type Shift } from "@/lib/shutdown";
import { printReport } from "@/lib/report-print";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type Person = { id: string; full_name: string; employee_no: string; position: string | null };
type Log = Punch & { employee_id: string; employees: Person | null };
type Review = {
  id: string;
  work_day: string;
  employee_id: string;
  employee_name: string;
  employee_no: string;
  action: "plan" | "approve" | "reject";
  shift: Shift;
  punches: string[];
  actor_name: string;
  reason: string;
  created_at: string;
  devices: string[];
};
const db = supabase as any;
const kinds = Object.keys(shifts) as Shift[];
const labels = { plan: "تخطيط", approve: "اعتماد", reject: "عدم اعتماد" };
const offset = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
const esc = (v: unknown) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const selectStyle = "rounded-md border bg-background p-2 text-sm";
function build(day: string, person: Person, logs: Log[], history: Review[]) {
  const analysis = classify(day, logs);
  const decision = history.find((r) => r.action !== "plan");
  const plan = history.find((r) => r.action === "plan");
  const recorded = new Set(decision?.punches);
  const stale =
    !!decision &&
    (decision.punches.some((id) => !analysis.rawIds.includes(id)) ||
      analysis.punches.some((p) => !p.ids.some((id) => recorded.has(id))));
  const approved = !stale && decision?.action === "approve";
  const status = stale
    ? "تغيّرت البصمات"
    : approved
      ? "معتمد"
      : decision
        ? "غير معتمد"
        : analysis.kind
          ? plan && plan.shift !== analysis.kind
            ? "يختلف عن المخطط"
            : "بانتظار الاعتماد"
          : analysis.issue;
  return { day, person, history, plan, decision, approved, status, ...analysis };
}
type Row = ReturnType<typeof build>;
async function collect(from: string, to: string, devices: string[]) {
  const history = await loadAllRows<Review>((a, b) =>
    db
      .from("shutdown_reviews")
      .select("*")
      .gte("work_day", offset(from, -1))
      .lte("work_day", offset(to, 1))
      .order("created_at", { ascending: false })
      .order("id")
      .range(a, b),
  );
  const logs = await loadAllRows<Log>((a, b) =>
    db
      .from("attendance_logs")
      .select(
        "id,employee_id,device_id,verify_time,status,is_suspicious,employees(id,full_name,employee_no,position)",
      )
      .in("device_id", devices)
      .not("employee_id", "is", null)
      .gte("verify_time", offset(from, -1) + "T04:00:00+03:00")
      .lt("verify_time", offset(to, 1) + "T14:31:00+03:00")
      .order("verify_time")
      .order("id")
      .range(a, b),
  );
  const people = new Map<string, Person>(),
    groups = new Map<string, Log[]>(),
    audit = new Map<string, Review[]>();
  for (const h of history) {
    const key = h.work_day + h.employee_id;
    if (!audit.has(key)) audit.set(key, []);
    audit.get(key)!.push(h);
    if (h.devices.some((id) => devices.includes(id)))
      people.set(h.employee_id, {
        id: h.employee_id,
        full_name: h.employee_name,
        employee_no: h.employee_no,
        position: null,
      });
  }
  for (const p of logs) {
    if (!p.employees) continue;
    people.set(p.employee_id, p.employees);
    if (!groups.has(p.employee_id)) groups.set(p.employee_id, []);
    groups.get(p.employee_id)!.push(p);
  }
  // Planned employees without punches have no embedded employee record.
  const missing = [...people.keys()].filter((id) => !groups.has(id));
  for (let i = 0; i < missing.length; i += 80) {
    const { data, error } = await supabase
      .from("employees")
      .select("id,position")
      .in("id", missing.slice(i, i + 80));
    if (error) throw error;
    for (const employee of data) people.get(employee.id)!.position = employee.position;
  }
  const result: Row[] = [];
  for (const person of people.values()) {
    let available = groups.get(person.id) ?? [];
    for (let day = offset(from, -1); day <= to; day = offset(day, 1)) {
      const records = audit.get(day + person.id) ?? [];
      const row = build(day, person, available, records);
      const taken = new Set(row.decision?.action === "approve" ? row.decision.punches : []);
      if (row.kind) row.rawIds.forEach((id) => taken.add(id));
      available = available.filter((p) => !taken.has(p.id));
      if (
        day >= from &&
        (row.punches.length || records.some((h) => h.devices.some((id) => devices.includes(id))))
      )
        result.push(row);
    }
  }
  return result.sort(
    (a, b) =>
      a.day.localeCompare(b.day) || a.person.full_name.localeCompare(b.person.full_name, "ar"),
  );
}
function fields(r: Row) {
  const shift = r.approved ? r.decision!.shift : r.kind;
  return [
    r.person.full_name,
    r.person.position?.trim() || "—",
    r.person.employee_no,
    r.punches.map((p) => clock(p.minute % 1440) + (p.minute >= 1440 ? "⁺¹" : "")).join(" · ") ||
      "—",
    r.kind && r.minutes ? clock(r.minutes) : "—",
    r.approved ? String(shifts[r.decision!.shift].hours) : "—",
    shift === "double" ? "مزدوج" : shift === "extended" ? "مزدوج ممتد" : "",
  ];
}
const headers = [
  "الموظف",
  "المسمى الوظيفي",
  "الرقم",
  "البصمات بتوقيت بغداد",
  "المدة",
  "الإضافي",
  "الملاحظات",
];
export function ShutdownReport({ uid }: { uid: string }) {
  const [from, setFrom] = useState(offset(todayInBaghdad(), -1)),
    [to, setTo] = useState(todayInBaghdad());
  const key = "shutdown-devices:" + uid;
  const [ids, setIds] = useState<string[]>(() =>
    typeof window === "undefined"
      ? []
      : (localStorage.getItem(key)?.split(",").filter(Boolean) ?? []),
  );
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [page, setPage] = useState(0);
  const [row, setRow] = useState<Row | null>(null),
    [shift, setShift] = useState<Shift | "">(""),
    [reason, setReason] = useState("");
  const [batch, setBatch] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false),
    [lookup, setLookup] = useState("");
  const devices = useQuery({
    queryKey: ["shutdown-devices", uid],
    queryFn: async () => {
      const { data, error } = await supabase.from("devices").select("id,name").order("name");
      if (error) throw error;
      return data;
    },
  });
  const chosen = devices.data?.filter((d) => ids.includes(d.id)) ?? [];
  const valid = !!from && !!to && from <= to && to <= offset(from, 13);
  const report = useQuery({
    queryKey: ["shutdown", uid, from, to, chosen.map((d) => d.id)],
    enabled: valid && !!chosen.length,
    queryFn: () =>
      collect(
        from,
        to,
        chosen.map((d) => d.id),
      ),
    refetchInterval: row || batch.length ? false : 30000,
    retry: false,
  });
  const people = useQuery({
    queryKey: ["shutdown-directory", uid, lookup],
    enabled: lookup.trim().length >= 2 && report.isSuccess,
    queryFn: async () => {
      const term = lookup.trim();
      let q = supabase
        .from("employees")
        .select("id,full_name,employee_no,position")
        .eq("status", "active");
      q = /^\d+$/.test(term) ? q.eq("employee_no", term) : q.ilike("full_name", "%" + term + "%");
      const { data, error } = await q.limit(12);
      if (error) throw error;
      return data;
    },
  });
  const rows = report.data ?? [];
  const visible = rows.filter(
    (r) =>
      (r.person.full_name + " " + r.person.employee_no).includes(search.trim()) &&
      (filter === "all" ||
        (filter === "approved"
          ? r.approved
          : filter === "pending"
            ? !r.approved && r.status !== "غير معتمد"
            : r.kind === filter)),
  );
  const approved = visible.filter((r) => r.approved);
  const extra = approved.reduce((n, r) => n + shifts[r.decision!.shift].hours, 0);
  const current = Math.min(page, Math.max(0, Math.ceil(visible.length / 30) - 1));
  function open(r: Row) {
    setRow(r);
    setShift(r.kind ?? r.plan?.shift ?? "");
    setReason("");
    setLookup("");
  }
  const matching = visible.filter(
    (r) => !r.decision && r.kind && r.kind !== "extended" && (!r.plan || r.plan.shift === r.kind),
  );
  async function approveBatch() {
    if (!batch.length || !reason.trim() || saving) return;
    setSaving(true);
    try {
      const { error } = await db.from("shutdown_reviews").insert(
        batch.map((r) => ({
          work_day: r.day,
          employee_id: r.person.id,
          shift: r.kind,
          action: "approve",
          reason: reason.trim(),
          devices: chosen.map((d) => d.id),
          punches: r.rawIds,
        })),
      );
      if (error) throw error;
      toast.success("تم اعتماد " + batch.length + " وردية في سجل الشداون");
      setBatch([]);
      await report.refetch();
    } catch (e) {
      toast.error("تعذر اعتماد المجموعة · " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function save(action: Review["action"]) {
    if (!row || !shift || !reason.trim() || saving) return;
    setSaving(true);
    try {
      const { error } = await db.from("shutdown_reviews").insert({
        employee_id: row.person.id,
        work_day: row.day,
        action,
        shift,
        devices: chosen.map((d) => d.id),
        reason: reason.trim(),
        punches: action === "plan" ? [] : row.rawIds,
        previous_id: (action === "plan" ? row.plan : row.decision)?.id ?? null,
      });
      if (error) throw error;
      setRow(null);
      toast.success("تم تسجيل القرار في الشداون فقط");
      await report.refetch();
    } catch (e) {
      toast.error("تعذر الحفظ · " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const title = "تقرير الشداون · المحطة الخامسة";
  const period = from === to ? "التاريخ " + from : "من " + from + " إلى " + to;
  const startsDay = (i: number) => from !== to && visible[i]?.day !== visible[i - 1]?.day;
  function print() {
    const html = visible
      .map(
        (r, i) =>
          (startsDay(i)
            ? '<tr class="day-heading"><th colspan="8">تاريخ الوردية · ' + esc(r.day) + "</th></tr>"
            : "") +
          "<tr><td>" +
          (i + 1) +
          "</td>" +
          fields(r)
            .map((v, j) =>
              j === 3
                ? '<td dir="ltr">' +
                  v
                    .split(" · ")
                    .map((t) => "<span>" + esc(t) + "</span>")
                    .join("") +
                  "</td>"
                : "<td>" + esc(v) + "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("");
    if (
      !printReport(
        title,
        `<section class="ops-report" dir="rtl"><style>
 @page{size:A4 portrait;margin:10mm}
 body:has(.ops-report){padding:0}
 .ops-report .ops-metrics{margin:10px 0}
 .ops-report .ops-metrics div{padding:6px 10px}
 .ops-report .ops-metrics strong{font-size:17px}
 .ops-report .ops-roster{table-layout:fixed;font-variant-numeric:tabular-nums}
 .ops-report .ops-roster :is(td,th){padding:6px 3px;font-size:9.5px;white-space:normal;text-align:center;vertical-align:middle;line-height:1.5}
 .ops-report .ops-roster :is(td,th):nth-child(2){text-align:right;padding-right:6px;font-weight:bold}
 .ops-roster td:nth-child(5) span{display:inline-block;width:50%;white-space:nowrap}
 .ops-roster .day-heading{break-after:avoid}
 .ops-report .ops-roster .day-heading th{background:#e2efee;color:#164542;text-align:right;padding-inline:8px}
 .ops-roster td:last-child{font-weight:bold}
 .shutdown-signoff{break-inside:avoid;font-size:10px;color:var(--report-muted)}
 .shutdown-signoff p{display:flex;gap:8px;align-items:baseline;color:var(--report-ink);margin:14px 0}
 .shutdown-signoff p:after{content:"";flex:1;border-bottom:1px dotted var(--report-muted)}
 .shutdown-signoff p:last-child{width:42%;margin-inline-start:auto}
 tr{break-inside:avoid}tbody tr:nth-child(even){background:#eff7f6}</style>
 <header class="ops-header"><div><span class="ops-kicker">التشغيل الميداني / 05</span><h2>${title}</h2><p>${esc(chosen.map((d) => d.name).join(" · "))}</p></div><div class="ops-document"><b>كشف ورديات استثنائي</b><span>${esc(period)}</span></div></header>
 <div class="ops-metrics"><div>الورديات<strong>${visible.length}</strong></div><div>الحضور المعتمد<strong>${approved.length}</strong></div><div>الإضافي المعتمد<strong>${extra} س</strong></div><div>ممتد للمراجعة<strong>${visible.filter((r) => r.kind === "extended" && !r.approved).length}</strong></div></div>
 <table class="ops-roster"><colgroup>${[4, 19, 13, 8, 18, 8, 8, 22].map((w) => '<col style="width:' + w + '%">').join("")}</colgroup><thead><tr><th>#</th>${headers.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${html}</tbody></table>
 <div class="shutdown-signoff">⁺¹ اليوم التالي · المدة بين أول وآخر بصمة · هذا الكشف مستقل عن مسير الرواتب.<p>ملاحظات الإداري</p><p>توقيع إداري المشروع</p></div></section>`,
      )
    )
      toast.error("اسمح بالنوافذ المنبثقة للطباعة");
  }
  async function excel() {
    try {
      const x = await import("xlsx");
      const book = x.utils.book_new();
      const sheet = x.utils.aoa_to_sheet([
        [period],
        headers,
        ...visible.flatMap((r, i) => (startsDay(i) ? [[r.day], fields(r)] : [fields(r)])),
      ]);
      sheet["!cols"] = [32, 22, 12, 34, 10, 10, 38].map((wch) => ({ wch }));
      x.utils.book_append_sheet(book, sheet, "الشداون");
      x.writeFile(book, "shutdown-" + from + ".xlsx");
    } catch {
      toast.error("تعذر التصدير");
    }
  }

  return (
    <section dir="rtl" className="space-y-4">
      <header className="rounded-2xl bg-gradient-to-l from-slate-950 to-teal-900 p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-teal-200">
              <Clock3 size={16} />
              التشغيل الميداني • المحطة الخامسة
            </div>
            <h2 className="my-2 text-2xl font-bold">تقرير الشداون</h2>
            {valid && <p className="mb-1 text-sm font-semibold text-teal-100">{period}</p>}
            <p className="text-xs text-slate-200">
              سجل استثنائي مستقل عن الرواتب والحضور الاعتيادي
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={!visible.length || report.isError}
              onClick={print}
            >
              <Printer size={16} />
              طباعة A4 بالطول
            </Button>
            <Button
              variant="secondary"
              onClick={excel}
              disabled={!visible.length || report.isError}
            >
              <FileSpreadsheet size={16} />
              Excel
            </Button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-4 md:grid-cols-4">
          {[
            ["الورديات", visible.length],
            ["حضور معتمد", approved.length],
            ["إضافي معتمد", extra + " س"],
            ["بانتظار التحقق", visible.filter((r) => !r.kind && !r.decision).length],
          ].map(([title, n]) => (
            <div key={title}>
              <div className="text-xs text-teal-100">{title}</div>
              <strong className="text-2xl">{n}</strong>
            </div>
          ))}
        </div>
      </header>
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label>
            من
            <Input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setTo(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            إلى
            <Input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <Button
            variant="outline"
            onClick={() => {
              setFrom(offset(todayInBaghdad(), -1));
              setTo(todayInBaghdad());
              setPage(0);
            }}
          >
            أمس واليوم
          </Button>
          <Button variant="outline" disabled={!from} onClick={() => setTo(offset(from, 6))}>
            أسبوع كامل
          </Button>
          <Button
            disabled={!chosen.length || !valid || report.isFetching}
            variant="outline"
            onClick={() => report.refetch()}
          >
            <RefreshCw size={15} />
            تحديث
          </Button>
        </div>
        {!valid && <p>اختر فترة من يوم إلى 14 يوماً.</p>}
        <details open={!chosen.length}>
          <summary className="cursor-pointer text-sm font-medium">
            أجهزة المحطة الخامسة ({chosen.length}) ·{" "}
            {chosen.map((d) => d.name).join("، ") || "اختر الأجهزة لبدء التحليل"}
          </summary>
          <div className="mt-3 flex flex-wrap gap-3">
            {devices.isError
              ? "تعذر تحميل الأجهزة"
              : devices.isLoading
                ? "جارٍ التحميل"
                : !devices.data?.length
                  ? "لا توجد أجهزة متاحة"
                  : devices.data.map((d) => (
                      <label
                        key={d.id}
                        className="flex items-center gap-2 rounded-lg border p-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={ids.includes(d.id)}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...ids, d.id]
                              : ids.filter((id) => id !== d.id);
                            setIds(next);
                            setPage(0);
                            localStorage.setItem(key, next.join(","));
                          }}
                        />
                        {d.name}
                      </label>
                    ))}
          </div>
        </details>
      </div>
      {report.isLoading ? (
        <p>جارٍ مطابقة بصمات اليوم واليوم التالي…</p>
      ) : report.isError ? (
        <p role="alert">
          تعذر تحميل سجل الشداون. تحقق من تطبيق ملف SQL وصلاحية الحساب. {report.error.message}
        </p>
      ) : (
        report.isSuccess && (
          <>
            <p className="text-sm text-muted-foreground">
              التصنيف تلقائي من بصمات الأجهزة المختارة. تُنسب الوردية لتاريخ بدايتها. يتجدد الكشف كل
              ٣٠ ثانية أثناء فتح التبويب.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
              {kinds.map((k) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => {
                    setFilter(filter === k ? "all" : k);
                    setPage(0);
                  }}
                  className={
                    "rounded-xl border p-3 text-start transition hover:border-primary " +
                    (filter === k ? "border-primary bg-primary/10" : "bg-card")
                  }
                >
                  <span className="flex items-center justify-between font-bold">
                    {shifts[k].label}
                    <strong className="text-xl tabular-nums">
                      {rows.filter((r) => r.kind === k).length}
                    </strong>
                  </span>
                  <bdi dir="ltr" className="text-xs text-muted-foreground">
                    {shifts[k].span}
                  </bdi>
                  <span className="mt-1 block text-xs text-primary">
                    {shifts[k].hours ? "حضور + " + shifts[k].hours + " س إضافي" : "حضور بدون إضافي"}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                className="max-w-xs"
                placeholder="بحث بالاسم أو الرقم"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
              />
              <select
                aria-label="تصفية الورديات"
                className={selectStyle}
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">كل الورديات</option>
                <option value="pending">تحتاج مراجعة</option>
                <option value="approved">المعتمدة</option>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {shifts[k].label} · +{shifts[k].hours} س
                  </option>
                ))}
              </select>
              <Button
                disabled={!matching.length || report.isFetching}
                onClick={() => {
                  setReason("");
                  setBatch(matching);
                }}
              >
                مراجعة المكتشف تلقائياً ({matching.length})
              </Button>
            </div>
            <Dialog
              open={!!batch.length}
              onOpenChange={(v) => {
                if (!v && !saving) setBatch([]);
              }}
            >
              <DialogContent dir="rtl">
                <DialogTitle>اعتماد الورديات المكتشفة تلقائياً</DialogTitle>
                <p>
                  تشمل كل صفحات النتائج المفلترة دون اشتراط خطة. تُراجع الحالات الممتدة والمتعارضة
                  مع الخطة والقرارات السابقة بشكل فردي.
                </p>
                <div className="max-h-[40vh] overflow-auto">
                  {batch.map((r) => (
                    <p className="border-b py-2 text-sm" key={r.day + r.person.id}>
                      {r.day} · {r.person.full_name} · {shifts[r.kind!].label} · +
                      {shifts[r.kind!].hours} س
                    </p>
                  ))}
                </div>
                <Input
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="سبب الاعتماد"
                />
                <Button disabled={saving || !reason.trim()} onClick={approveBatch}>
                  تأكيد اعتماد {batch.length} وردية
                </Button>
              </DialogContent>
            </Dialog>
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer">تخطيط اختياري ليوم {from}</summary>
              <Input
                className="mt-2"
                placeholder="اسم الموظف أو رقمه"
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
              />
              {people.isError
                ? "تعذر البحث"
                : people.isLoading
                  ? "جارٍ البحث"
                  : people.data?.length === 0
                    ? "لا نتائج"
                    : people.data?.map((p) => (
                        <Button
                          key={p.id}
                          variant="ghost"
                          onClick={() =>
                            open(
                              rows.find((r) => r.day === from && r.person.id === p.id) ??
                                build(from, p, [], []),
                            )
                          }
                        >
                          {p.full_name} · {p.employee_no}
                        </Button>
                      ))}
            </details>
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full whitespace-nowrap text-right text-sm [&_td]:p-3 [&_th]:p-3">
                <thead className="bg-muted text-xs">
                  <tr>
                    {headers.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.slice(current * 30, current * 30 + 30).map((r, i) => (
                    <Fragment key={r.day + r.person.id}>
                      {from !== to && (i === 0 || startsDay(current * 30 + i)) && (
                        <tr className="bg-muted/60">
                          <th colSpan={headers.length}>تاريخ الوردية · {r.day}</th>
                        </tr>
                      )}
                      <tr className="border-t hover:bg-muted/40">
                        {fields(r).map((v, i) => (
                          <td
                            key={i}
                            dir={i === 3 ? "ltr" : undefined}
                            className={i === 6 ? "min-w-48 w-[22%] font-bold text-primary" : ""}
                          >
                            {v}
                            {i === 0 && (
                              <Button
                                size="sm"
                                className="ms-2 text-foreground"
                                variant="outline"
                                title={r.status}
                                onClick={() => open(r)}
                              >
                                مراجعة
                              </Button>
                            )}
                          </td>
                        ))}
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {!visible.length && (
                <p className="p-6 text-center">لا توجد ورديات مطابقة للفترة والأجهزة المختارة.</p>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Button variant="outline" disabled={!current} onClick={() => setPage(current - 1)}>
                السابق
              </Button>
              {current + 1} / {Math.max(1, Math.ceil(visible.length / 30))}
              <Button
                variant="outline"
                disabled={(current + 1) * 30 >= visible.length}
                onClick={() => setPage(current + 1)}
              >
                التالي
              </Button>
              ⁺¹ اليوم التالي · المدة بين أول وآخر بصمة
            </div>
          </>
        )
      )}
      <Dialog
        open={!!row}
        onOpenChange={(v) => {
          if (!v && !saving) setRow(null);
        }}
      >
        <DialogContent dir="rtl" className="max-h-[90dvh] overflow-auto">
          {row && (
            <>
              <DialogTitle>
                {row.person.full_name} · {row.day}
              </DialogTitle>
              <p className="text-sm">
                {row.status} · {row.kind ? shifts[row.kind].label : row.issue}
              </p>
              {row.punches.map((p) => (
                <div key={p.id} className="flex justify-between border-b pb-1 text-sm">
                  <bdi>
                    {p.minute >= 1440 ? offset(row.day, 1) : row.day} {clock(p.minute % 1440)}
                  </bdi>
                  {chosen.find((d) => d.id === p.device_id)?.name} · رمز {p.status ?? "—"}
                </div>
              ))}
              <select
                aria-label="تصنيف الوردية"
                className={selectStyle}
                value={shift}
                onChange={(e) => setShift(e.target.value as Shift)}
              >
                <option value="">حدد الوردية</option>
                {kinds.map((k) => (
                  <option value={k} key={k}>
                    {shifts[k].label} · {shifts[k].span} · +{shifts[k].hours} ساعة
                  </option>
                ))}
              </select>
              {shift && <p>عند الاعتماد · حضور اعتيادي واحد + {shifts[shift].hours} ساعة إضافية</p>}
              {(shift === "extended" || row.minutes > 1440) && (
                <p className="text-amber-600">
                  وردية ممتدة تتجاوز 24 ساعة، راجع الاستمرارية والسلامة قبل الاعتماد.
                </p>
              )}
              <Input
                maxLength={500}
                placeholder="سبب القرار أو التعديل (مطلوب)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                {(["plan", "approve", "reject"] as const).map((a) => (
                  <Button
                    variant={a === "approve" ? "default" : "outline"}
                    key={a}
                    disabled={
                      saving ||
                      !shift ||
                      !reason.trim() ||
                      (a === "approve" && row.punches.length < 2)
                    }
                    onClick={() => save(a)}
                  >
                    {labels[a]}
                  </Button>
                ))}
              </div>
              <h3 className="font-bold">سجل القرارات</h3>
              {row.history.map((h) => (
                <p key={h.id} className="break-words border-t pt-2 text-xs">
                  {labels[h.action]} · {shifts[h.shift].label} · {h.actor_name} ·{" "}
                  {new Date(h.created_at).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" })}
                  <br />
                  {h.reason}
                </p>
              ))}
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
