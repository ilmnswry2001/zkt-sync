import { DocumentPrintPreview } from "@/components/DocumentPrintPreview";
import { readWorkspaceName } from "@/lib/workspace-name";
import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Users,
  Eye,
  Paperclip,
  Pencil,
  Trash2,
  RefreshCw,
  Download,
  Plus,
  Undo2,
  Redo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { EmployeeDocumentsTab } from "@/components/EmployeeDocumentsTab";
import { HiringRequestsPage } from "@/routes/_authenticated/hiring-requests";
import {
  fields,
  keys,
  defaults,
  checks,
  display,
  editable,
  escapeSearch,
  type Key,
  type Person,
} from "@/lib/personnel-register";
import { db, allRows, excel, search, update } from "./data";
import { Archive, Expiries, Books, Guide, Sync } from "./Panels";
type Actions = {
  add: () => void;
  edit: (id: string) => void;
  remove: (row: Person) => void;
  view: (row: Person) => void;
  userId: string;
};
type Filters = Partial<Record<Key, string>>;
type View = { title: string; columns: Key[]; filters: Filters; term: string; status: string };
type Change = { row: Person; key: Key; next: string | null };
const tabs = [
  "قاعدة البيانات",
  "تكامل الملفات",
  "مستندات عامة شعبة شؤون الموظفين",
  "تعليمات",
  "طلبات التوظيف",
  "الانتهاءات",
  "مزامنة بيانات ERP",
  "أسماء الإضافات الأخيرة إلى الكتب الصادرة",
  "أرقام كتب الصادر",
];
export function PersonnelRegister(props: Actions) {
  const [tab, setTab] = useState("0");
  const qc = useQueryClient();
  const [files, setFiles] = useState<Person>();
  const [stats, setStats] = useState(false);
  const [marked, mark] = useState<string[]>([]);
  return (
    <section dir="rtl" className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="flex gap-3 items-center">
          <Users className="size-12 rounded-xl bg-sky-700 p-3 text-white" />
          <div>
            <h1 className="text-xl font-bold">قاعدة البيانات الشاملة للموظفين</h1>
            <p className="text-muted-foreground">
              انقر مرتين على الخلية للتعديل أو استخدم زر القلم لفتح ملف الموظف
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => qc.invalidateQueries({ queryKey: ["employees"] })}
          >
            <RefreshCw />
            تحديث
          </Button>
          <Button className="bg-emerald-700 text-white" onClick={props.add}>
            <Plus />
            إضافة موظف جديد
          </Button>
          {tab === "0" && (
            <Button variant="outline" aria-pressed={stats} onClick={() => setStats(!stats)}>
              <Eye />
              مربعات الإحصائية
            </Button>
          )}
        </div>
      </div>
      <Tabs dir="rtl" value={tab} onValueChange={setTab}>
        <TabsList className="h-auto w-full flex-wrap gap-1">
          {tabs.map((t, i) => (
            <TabsTrigger
              className="whitespace-normal min-h-9 data-[state=active]:text-sky-700 dark:data-[state=active]:text-sky-300"
              key={t}
              value={String(i)}
            >
              {t}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={tab} className="mt-4 min-w-0">
          {tab === "0" || tab === "1" || tab === "7" ? (
            <Grid key={tab} mode={tab} marked={marked} {...props} stats={stats} files={setFiles} />
          ) : tab === "2" ? (
            <Archive user={props.userId} />
          ) : tab === "3" ? (
            <Guide />
          ) : tab === "4" ? (
            <HiringRequestsPage />
          ) : tab === "5" ? (
            <Expiries />
          ) : tab === "6" ? (
            <Sync />
          ) : (
            <Books
              mark={(ids) => {
                mark(ids);
                setTab("7");
              }}
            />
          )}
        </TabsContent>
      </Tabs>
      <Dialog open={!!files} onOpenChange={(o) => !o && setFiles(undefined)}>
        <DialogContent dir="rtl" className="max-h-[90vh] max-w-6xl overflow-auto">
          <DialogTitle>أضبارة {files?.full_name}</DialogTitle>
          {files && <EmployeeDocumentsTab employee={files} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
function Grid({
  marked,
  mode,
  stats,
  userId,
  files,
  view,
  edit,
  remove,
}: Actions & { marked: string[]; mode: string; stats: boolean; files: (p: Person) => void }) {
  const qc = useQueryClient(),
    audit = mode === "1",
    recent = mode === "7",
    main = mode === "0";
  const [weekOffset, shift] = useState(0);
  const sunday = new Date(Date.now() + 10800000);
  sunday.setUTCHours(0, 0, 0, 0);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay() + weekOffset * 7);
  const week = new Date(+sunday - 10800000).toISOString(),
    end = new Date(+sunday - 10800000 + 604800000).toISOString();
  const weekly = useQuery({
    queryKey: ["employees", "register", "week", week, userId],
    enabled: audit,
    queryFn: async () => {
      const r = await db.rpc("personnel_week", { p_begin: week });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const confirmFile = useMutation({
    mutationFn: async ({ person, medium }: { person: Person; medium: "paper" | "digital" }) => {
      const r = await db
        .from("personnel_file_events")
        .insert({ employee_id: person.id, medium, confirmed: !person[medium] });
      if (r.error) throw r.error;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["employees", "register"] });
      toast.success("تم تسجيل المراجعة");
    },
    onError: () => toast.error("تعذر تسجيل المراجعة"),
  });
  function review(person: Person, medium: "paper" | "digital") {
    return (
      <Button
        variant={person[medium] ? "default" : "outline"}
        disabled={confirmFile.isPending}
        onClick={() => {
          if (
            confirm(
              (person[medium] ? "إلغاء تأكيد" : "تأكيد اكتمال") +
                " الملف " +
                (medium === "paper" ? "الورقي" : "الإلكتروني") +
                " لـ " +
                person.full_name +
                "؟",
            )
          )
            confirmFile.mutate({ person, medium });
        }}
      >
        {person[medium] ? "مؤكد · إلغاء" : "ناقص · تأكيد"}
      </Button>
    );
  }
  const [page, go] = useState(0),
    [size, resize] = useState(50),
    [status, setStatus] = useState(recent ? "" : "active");
  const [term, setTerm] = useState(""),
    [filters, setFilters] = useState<Filters>({});
  const [columns, show] = useState<Key[]>(
    recent
      ? [
          "employee_no",
          "id_no",
          "full_name",
          "position",
          "department_name",
          "salary_type",
          "phone1",
          "identity_or_passport_number",
          "appointment_decision",
          "appointment_decision_date",
        ]
      : defaults,
  );
  const [sort, order] = useState<string>(recent ? "appointment_decision_date" : "created_at"),
    [asc, ascending] = useState(false);
  const printStaff = useMutation({
    mutationFn: async () => {
      const records = new Map<string, Pick<Person, "employee_no" | "full_name" | "department_name" | "position" | "status">>();
      for (let i = 0; i < selected.length; i += 50) {
        const ids = selected.slice(i, i + 50).map(row => row.id);
        const { data, error } = await db.from("personnel_register")
          .select("id,employee_no,full_name,department_name,position,status").in("id", ids);
        if (error) throw error;
        if (data.length !== ids.length) throw new Error("تغيّرت السجلات المتاحة. حدّث القائمة وأعد التحديد.");
        for (const row of data) records.set(row.id, row);
      }
      return selected.map(row => ({ ...records.get(row.id)!, id: row.id }));
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const [jump, setJump] = useState(""),
    [group, setGroup] = useState("الكل"),
    [selected, select] = useState<Person[]>([]);
  const [past, history] = useState<Change[]>([]),
    [future, redo] = useState<Change[]>([]);
  const [cell, open] = useState<Change>();
  const storage = "personnel.views." + userId;
  const [views, save] = useState<View[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storage) || "[]");
    } catch {
      return [];
    }
  });
  const q = useDebouncedValue(term),
    applied = useDebouncedValue(filters);
  const base = () => db.from("personnel_register");
  const counts = useQuery({
    queryKey: ["employees", "register-count", userId],
    enabled: main,
    queryFn: async () => {
      const count = async (active: boolean) => {
        const req = base().select("id", { head: true, count: "exact" });
        const res = await (active ? req.eq("status", "active") : req);
        if (res.error) throw res.error;
        return res.count ?? 0;
      };
      const total = await count(false),
        active = await count(true);
      return [total, active, total - active];
    },
  });
  async function load(offset: number, n: number, exporting = false) {
    let req = base().select("*", { count: exporting ? undefined : "exact" });
    if (status === "active") req = req.eq("status", "active");
    else if (status) req = req.neq("status", "active");
    if (recent) {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      req = marked.length
        ? req.or("created_at.gte." + since + ",id.in.(" + marked.join(",") + ")")
        : req.gte("created_at", since);
    }
    if (q.trim()) req = req.or(search(recent ? columns : keys, q));
    for (const k of keys)
      if (applied[k]?.trim()) {
        const v = applied[k]!.trim();
        if (k === "status" && ["نشط", "غير نشط", "منتهي"].includes(v))
          req = req.eq(
            "status",
            v === "نشط" ? "active" : v === "منتهي" ? "terminated" : "inactive",
          );
        else req = req.ilike(k, "%" + escapeSearch(v) + "%");
      }
    if (group === "ناقص إلكترونياً") req = req.eq("digital", false);
    if (group === "ناقص ورقياً") req = req.eq("paper", false);
    if (group === "ناقص بالنسختين") req = req.eq("paper", false).eq("digital", false);
    if (group === "الورقي فقط ناقص") req = req.eq("paper", false).eq("digital", true);
    if (group === "الإلكتروني فقط ناقص") req = req.eq("paper", true).eq("digital", false);
    if (group === "المكتمل") req = req.eq("paper", true).eq("digital", true);
    if (group === "قيد المتابعة" || group === "نواقص سابقة")
      req = req.or("digital.eq.false,paper.eq.false");
    if (audit) {
      req = req.lt("created_at", end);
      if (group === "نواقص سابقة") req = req.lt("created_at", week);
      else if (group === "حركة الأسبوع") req = req.gte("last_check", week).lt("last_check", end);
      else req = req.gte("created_at", week);
    }
    const { data, error, count } = await req
      .order(sort, { ascending: asc, nullsFirst: false })
      .order("id")
      .range(offset, offset + n - 1);
    if (error) throw error;
    return { rows: data, count: count ?? 0 };
  }
  const query = useQuery({
    queryKey: [
      "employees",
      "register",
      userId,
      mode,
      marked,
      weekOffset,
      page,
      size,
      q,
      applied,
      status,
      sort,
      asc,
      group,
    ],
    queryFn: () => load(page * size, size),
  });
  const rows = query.data?.rows ?? [],
    count = query.data?.count ?? 0;
  const download = useMutation({
    mutationFn: async (only: boolean) => {
      const list = only ? selected : await allRows(async (i) => (await load(i, 250, true)).rows);
      await excel(
        [columns.map((k) => fields[k]), ...list.map((p) => columns.map((k) => display(k, p[k])))],
        tabs[Number(mode)],
      );
    },
    onError: () => toast.error("تعذر التصدير، تحقق من النتائج والصلاحية"),
  });
  const change = useMutation({
    mutationFn: async ({ action }: { action: Change; dir: number }) => {
      if (!editable.has(action.key)) throw Error("الحقل مقفل");
      const stamp = await update(action.row, { [action.key]: action.next });
      return {
        ...action,
        row: { ...action.row, [action.key]: action.next, updated_at: stamp },
        next: action.row[action.key],
      };
    },
    onSuccess: (inverse, { dir }) => {
      const refresh = (a: Change[]) =>
        a.map((c) => (c.row.id === inverse.row.id ? { ...c, row: inverse.row } : c));
      history((a) => refresh(dir === -1 ? a.slice(0, -1) : [...a, inverse]));
      redo((a) => refresh(dir === 0 ? [] : dir === -1 ? [...a, inverse] : a.slice(0, -1)));
      qc.invalidateQueries({ queryKey: ["employee-profile", inverse.row.id] });
      open(undefined);
      toast.success("تم تحديث الحقل");
      qc.invalidateQueries({ queryKey: ["employees"] });
    },
    onError: (e) => toast.error(e.message),
  });
  function reset() {
    go(0);
    setTerm("");
    setFilters({});
    setStatus("");
    setGroup("الكل");
    select([]);
  }
  function choose(k: Key, value: string) {
    go(0);
    setFilters((prev) => ({ ...prev, [k]: value }));
  }
  function toggle(p: Person) {
    select((a) => (a.some((x) => x.id === p.id) ? a.filter((x) => x.id !== p.id) : [...a, p]));
  }
  function saveView(next: View[]) {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      save(next);
    } catch {
      toast.error("تعذر حفظ الفلتر في المتصفح");
    }
  }
  const chips = ["الكل", "نشط", "غير نشط"];
  return (
    <div className="space-y-3">
      {main && stats && (
        <div className="grid grid-cols-3 gap-3">
          {chips.map((s, i) => (
            <div className="rounded-xl border bg-card p-4" key={s}>
              {s}
              <strong className="block text-xl">{counts.data?.[i] ?? "—"}</strong>
            </div>
          ))}
        </div>
      )}
      {main && (
        <div className="flex flex-wrap gap-2 rounded-xl border bg-card p-3">
          <Button variant="outline" onClick={() => show(defaults)}>
            الكل ★
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              show([
                "employee_no",
                "full_name",
                "files",
                ...checks,
                "last_review_date",
                "last_review_notes",
              ])
            }
          >
            تكامل الأضابير وتدقيقها ★
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              show([
                "employee_no",
                "full_name",
                "department_name",
                "executive_guidance_follow_up",
                "executive_guidance_notes",
                "last_review_date",
              ])
            }
          >
            متابعة توجيهات مدير الشركة
          </Button>
          {views.map((v, i) => (
            <div key={i} className="flex items-center gap-1">
              <Button
                variant="secondary"
                onClick={() => {
                  show(v.columns);
                  setFilters(v.filters);
                  setTerm(v.term);
                  setStatus(v.status);
                  go(0);
                }}
              >
                {v.title}
              </Button>
              <button
                aria-label={"حذف الفلتر " + v.title}
                onClick={() => saveView(views.filter((x) => x !== v))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {recent && (
        <p>
          الموظفون المضافون خلال آخر ٣٠ يوماً والموظفون المحددون من كتب الصادر ({marked.length})
        </p>
      )}
      {audit && (
        <>
          <h2 className="font-bold">متابعة ملفات التعيين</h2>
          {weekly.isError ? (
            <p role="alert">تعذر تحميل أعداد الأسبوع</p>
          ) : (
            weekly.data && (
              <div className="rounded-lg bg-muted p-3">
                حركة الأسبوع · إلكترونياً {weekly.data.d_yes} تأكيد، {weekly.data.d_no} إلغاء ·
                ورقياً {weekly.data.p_yes} تأكيد، {weekly.data.p_no} إلغاء
              </div>
            )
          )}
          <p>الأعداد حسب تاريخ الإضافة والتأكيد الحالي للمراجعة. حركة الأسبوع حسب آخر مراجعة.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                shift(weekOffset - 1);
                go(0);
              }}
            >
              الأسبوع السابق
            </Button>
            أسبوع يبدأ الأحد {sunday.toISOString().slice(0, 10)}
            <Button
              disabled={!weekOffset}
              variant="outline"
              onClick={() => {
                shift(weekOffset + 1);
                go(0);
              }}
            >
              الأسبوع التالي
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              "الكل",
              "الجدد",
              "المكتمل",
              "قيد المتابعة",
              "نواقص سابقة",
              "حركة الأسبوع",
              "ناقص إلكترونياً",
              "ناقص ورقياً",
              "ناقص بالنسختين",
              "الورقي فقط ناقص",
              "الإلكتروني فقط ناقص",
            ].map((g, i) => (
              <Button
                key={g}
                variant={group === g ? "default" : "outline"}
                onClick={() => {
                  setGroup(g);
                  go(0);
                }}
              >
                {g}{" "}
                {i > 0 && i < 5 && weekly.data?.[["", "added", "done", "pending", "previous"][i]]}
              </Button>
            ))}
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-4">
        <Input
          className="min-w-0 basis-64 grow"
          placeholder="بحث شامل في جميع الموظفين"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            go(0);
          }}
        />
        {main && (
          <>
            <Input
              list="fieldJump"
              className="w-52"
              placeholder="ابحث عن اسم العمود"
              value={jump}
              onChange={(e) => setJump(e.target.value)}
            />
            <datalist id="fieldJump">
              {keys.map((k) => (
                <option key={k}>{fields[k]}</option>
              ))}
            </datalist>
            <Button
              variant="outline"
              disabled={!keys.some((k) => fields[k] === jump)}
              onClick={() => {
                const k = keys.find((k) => fields[k] === jump)!;
                if (!columns.includes(k)) show([...columns, k]);
                requestAnimationFrame(() =>
                  document
                    .getElementById("head-" + k)
                    ?.scrollIntoView({ inline: "center", block: "nearest" }),
                );
              }}
            >
              انتقال
            </Button>
            {(["department_name", "nationality", "data_entry_by", "approval", "roo"] as Key[]).map(
              (k) => (
                <Input
                  key={k}
                  className="w-44"
                  placeholder={fields[k]}
                  value={filters[k] ?? ""}
                  onChange={(e) => choose(k, e.target.value)}
                />
              ),
            )}
            <details className="w-full">
              <summary className="cursor-pointer font-semibold">
                الأعمدة ({columns.length} من {keys.length})
              </summary>
              <div className="grid gap-2 py-3 sm:grid-cols-3 xl:grid-cols-5">
                {keys.map((k, i) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      disabled={i < 2}
                      checked={columns.includes(k)}
                      onChange={() =>
                        show(
                          keys.filter((x) =>
                            x === k ? !columns.includes(k) : columns.includes(x),
                          ),
                        )
                      }
                    />{" "}
                    {fields[k]}
                  </label>
                ))}
              </div>
              <Button variant="outline" onClick={() => show(keys)}>
                إظهار الكل
              </Button>
            </details>
            {chips.map((s, i) => (
              <Button
                key={s}
                variant={status === ["", "active", "inactive"][i] ? "default" : "outline"}
                onClick={() => {
                  setStatus(["", "active", "inactive"][i]);
                  go(0);
                }}
              >
                {s} ({counts.data?.[i] ?? "—"})
              </Button>
            ))}
            <Button
              variant="outline"
              onClick={() => {
                const title = prompt("اسم الفلتر الخاص بهذا المتصفح")?.trim();
                if (title) saveView([...views, { title, columns, term, filters, status }]);
              }}
            >
              <Plus />
              حفظ فلتر
            </Button>
            <Button
              variant="outline"
              aria-label="تراجع"
              disabled={!past.length || change.isPending}
              onClick={() => change.mutate({ action: past.at(-1)!, dir: -1 })}
            >
              <Undo2 />
            </Button>
            <Button
              variant="outline"
              aria-label="إعادة"
              disabled={!future.length || change.isPending}
              onClick={() => change.mutate({ action: future.at(-1)!, dir: 1 })}
            >
              <Redo2 />
            </Button>
          </>
        )}
        {recent && (
          <>
            <Button
              onClick={() =>
                select([...new Map([...selected, ...rows].map((p) => [p.id, p])).values()])
              }
            >
              تحديد الصفحة
            </Button>
            <Button variant="outline" onClick={() => select([])}>
              إلغاء التحديد
            </Button>
            <Button
              disabled={!selected.length || download.isPending}
              onClick={() => download.mutate(true)}
            >
              تصدير المحدد ({selected.length})
            </Button>
          </>
        )}
        <Button
          variant="outline"
          onClick={() => {
            reset();
            if (audit) setStatus("active");
          }}
        >
          مسح الفلاتر
        </Button>
        {!audit && (
          <Button
            disabled={!rows.length || download.isPending}
            onClick={() => download.mutate(false)}
          >
            <Download />
            {download.isPending ? "جارٍ التصدير" : "تصدير Excel"}
          </Button>
        )}
        {main && (
          <Button variant="outline" disabled={!rows.length || query.isError}
            onClick={() => select([...new Map([...selected, ...rows].map(p => [p.id, p])).values()])}>
            تحديد الصفحة
          </Button>
        )}
        {(main || recent) && selected.length > 0 && (
          <>
            <Button disabled={query.isError || printStaff.isPending} onClick={() => printStaff.mutate()}>
              {printStaff.isPending ? "جارٍ تجهيز الكشف…" : "معاينة كشف الموظفين"} ({selected.length})
            </Button>
            {main && <Button variant="outline" onClick={() => select([])}>إلغاء التحديد</Button>}
            {printStaff.data && !query.isError && <DocumentPrintPreview title="كشف الموظفين المحددين" count={1}
              onClose={() => printStaff.reset()}>
              <article className="hr" dir="rtl">
                <header><div><strong>{readWorkspaceName()}</strong><h1>كشف الموظفين</h1></div>
                  <b>عدد الموظفين · {printStaff.data.length}</b></header>
                <table className="roster">
                  <thead><tr>{["الرقم الوظيفي", "الاسم", "القسم", "الصفة الوظيفية", "الحالة"].map(label =>
                    <th scope="col" key={label}>{label}</th>)}</tr></thead>
                  <tbody>{printStaff.data.map(person => (
                    <tr key={person.id}>
                      {(["employee_no", "full_name", "department_name", "position", "status"] as const).map(k =>
                        <td key={k} data-label={fields[k]}><bdi>{display(k, person[k]) || "—"}</bdi></td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </article>
            </DocumentPrintPreview>}
          </>
        )}
        {main && selected.length > 0 && (
          <Button disabled={download.isPending} onClick={() => download.mutate(true)}>
            تصدير المحدد ({selected.length})
          </Button>
        )}
        {Object.entries(filters).map(
          ([k, v]) =>
            v && (
              <Button variant="secondary" key={k} onClick={() => choose(k as Key, "")}>
                {fields[k as Key]} · {v} ×
              </Button>
            ),
        )}
      </div>
      {query.isError ? (
        <p role="alert">
          تعذر تحميل السجلات. تحقق من الترحيل والصلاحيات.{" "}
          <Button onClick={() => query.refetch()}>إعادة المحاولة</Button>
        </p>
      ) : (
        <>
          <div
            tabIndex={0}
            className="max-h-[65vh] overflow-auto rounded-xl border bg-card"
            dir="ltr"
          >
            <table className="w-full text-center text-xs">
              <thead className="sticky top-0 z-20 bg-muted">
                <tr>
                  {audit
                    ? [
                        "الموظف",
                        "تاريخ الإضافة",
                        "إلكترونياً",
                        "ورقياً",
                        "المتبقي",
                        "الأضبارة",
                      ].map((t) => (
                        <th className="p-3" key={t}>
                          {t}
                        </th>
                      ))
                    : columns.map((k, i) => (
                        <th
                          id={"head-" + k}
                          key={k}
                          className={
                            "border-b-2 border-sky-600 bg-muted p-2 " +
                            (i === 0
                              ? "sticky left-0 z-10 w-24 min-w-24"
                              : i === 1
                                ? "sticky left-24 z-10 min-w-44"
                                : "min-w-36")
                          }
                          dir="rtl"
                        >
                          <button
                            className="min-h-10"
                            onClick={() => {
                              ascending(k === sort ? !asc : true);
                              order(k);
                              go(0);
                            }}
                          >
                            {fields[k]} ({keys.indexOf(k) + 1}){" "}
                            {sort === k ? (asc ? "↑" : "↓") : "↕"}
                          </button>
                          <Input
                            className="h-7 bg-background text-xs"
                            aria-label={"فلترة " + fields[k]}
                            value={filters[k] ?? ""}
                            onChange={(e) => choose(k, e.target.value)}
                          />
                        </th>
                      ))}
                  {main && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr
                    key={p.id}
                    className={
                      selected.some((x) => x.id === p.id)
                        ? "bg-primary/10"
                        : "border-b hover:bg-muted/50"
                    }
                  >
                    {audit ? (
                      <>
                        <td>
                          <button onClick={() => view(p)}>{p.full_name}</button>
                        </td>
                        <td>{p.created_at.slice(0, 10)}</td>
                        <td>
                          {review(p, "digital")} · {p.files} مرفق
                        </td>
                        <td>
                          {review(p, "paper")} · {p.paper_count}/{checks.length}
                        </td>
                        <td><span className={"inline-flex whitespace-nowrap rounded-full border px-3 py-1 font-semibold " +
                          (p.paper && p.digital ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" :
                            "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300")}>
                          {p.paper && p.digital ? "مكتمل" : p.digital ? "ناقص ورقياً" : p.paper ? "ناقص إلكترونياً" : "ناقص بالنسختين"}
                        </span></td>
                        <td>
                          <Button variant="ghost" onClick={() => files(p)}>
                            عرض الملفات
                          </Button>
                        </td>
                      </>
                    ) : (
                      columns.map((k, i) => (
                        <td
                          key={k}
                          dir="rtl"
                          className={
                            "border-e p-2 " +
                            (i === 0
                              ? "sticky left-0 bg-card"
                              : i === 1
                                ? "sticky left-24 bg-card"
                                : "")
                          }
                        >
                          {(main || recent) && i === 0 && (
                            <input
                              type="checkbox"
                              aria-label={"تحديد " + p.full_name}
                              checked={selected.some((s) => s.id === p.id)}
                              onChange={() => toggle(p)}
                            />
                          )}
                          {k === "files" ? (
                            <Button variant="outline" onClick={() => files(p)}>
                              <Paperclip />
                              {p.files}
                            </Button>
                          ) : i < 2 && main ? (
                            <button className="font-semibold text-primary" onClick={() => view(p)}>
                              {p[k]} {i === 1 && <Eye className="inline size-4" />}
                            </button>
                          ) : (
                            <button
                              className="w-full min-h-10 break-words"
                              onCopy={(e) => {
                                e.preventDefault();
                                e.clipboardData.setData("text/plain", display(k, p[k]) ?? "");
                              }}
                              onPaste={(e) => {
                                if (!editable.has(k)) return;
                                e.preventDefault();
                                open({
                                  row: p,
                                  key: k,
                                  next: e.clipboardData.getData("text/plain").trim(),
                                });
                              }}
                              onClick={(e) => {
                                if (e.ctrlKey || e.shiftKey) toggle(p);
                              }}
                              onDoubleClick={() =>
                                editable.has(k) ? open({ row: p, key: k, next: p[k] }) : edit(p.id)
                              }
                              onKeyDown={(e) => {
                                if (e.key !== "Enter") return;
                                if (editable.has(k)) open({ row: p, key: k, next: p[k] });
                                else edit(p.id);
                              }}
                            >
                              {display(k, p[k]) || "—"}
                            </button>
                          )}
                          {(k === "phone1" || k === "phone2") && p[k] && (
                            <a
                              className="text-primary underline"
                              target="_blank"
                              rel="noopener noreferrer"
                              href={
                                "https://wa.me/" +
                                p[k].replace(/\D/g, "").replace(/^0?7(?=\d{9}$)/, "9647")
                              }
                            >
                              واتساب
                            </a>
                          )}
                        </td>
                      ))
                    )}
                    {main && (
                      <td>
                        <Button aria-label="تعديل" variant="ghost" onClick={() => edit(p.id)}>
                          <Pencil />
                        </Button>
                        <Button aria-label="حذف" variant="ghost" onClick={() => remove(p)}>
                          <Trash2 />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {query.isLoading ? (
            <p role="status">جارٍ تحميل السجلات…</p>
          ) : !rows.length ? (
            <p>لا توجد نتائج مطابقة</p>
          ) : null}
          <Pager {...{ page, go, count, size, resize }} />
        </>
      )}
      <Dialog open={!!cell} onOpenChange={(v) => !v && open(undefined)}>
        <DialogContent dir="rtl">
          <DialogTitle>
            {cell && fields[cell.key]} · {cell?.row.full_name}
          </DialogTitle>
          {cell && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                change.mutate({ action: cell, dir: 0 });
              }}
            >
              <Input
                autoFocus
                type={/expiry|_date/.test(cell.key) ? "date" : "text"}
                value={cell.next ?? ""}
                onChange={(e) => open({ ...cell, next: e.target.value || null })}
              />
              <Button disabled={change.isPending || cell.row[cell.key] === cell.next}>حفظ</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
export function Pager({
  page,
  go,
  count,
  size = 50,
  resize,
}: {
  page: number;
  go: (n: number) => void;
  count: number;
  size?: number;
  resize?: (n: number) => void;
}) {
  const last = Math.max(0, Math.ceil(count / size) - 1);
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 py-2">
      {count} نتيجة
      {resize && (
        <select
          className="bg-card p-2"
          aria-label="حجم الصفحة"
          value={size}
          onChange={(e) => {
            resize(+e.target.value);
            go(0);
          }}
        >
          {[25, 50, 100].map((v) => (
            <option key={v} value={v}>
              {v} سطر
            </option>
          ))}
        </select>
      )}
      <Button variant="outline" disabled={!page} onClick={() => go(0)}>
        الأولى
      </Button>
      <Button variant="outline" disabled={!page} onClick={() => go(page - 1)}>
        السابق
      </Button>
      <Input
        aria-label="الصفحة"
        className="w-20"
        type="number"
        min={1}
        max={last + 1}
        value={page + 1}
        onChange={(e) => go(Math.min(last, Math.max(0, +e.target.value - 1)))}
      />{" "}
      من {last + 1}
      <Button variant="outline" disabled={page >= last} onClick={() => go(page + 1)}>
        التالي
      </Button>
      <Button variant="outline" disabled={page >= last} onClick={() => go(last)}>
        الأخيرة
      </Button>
    </div>
  );
}
