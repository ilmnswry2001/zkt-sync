import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { matchPerson, fields, type Person } from "@/lib/personnel-register";
import type { EmployeeWorkbook } from "@/lib/excel-employees";
import { db, allRows, excel, search, update } from "./data";
import { Scan } from "./Scan";
import { Pager } from "./PersonnelRegister";
type QueryState = { isError: boolean; isLoading: boolean; refetch: () => unknown };
function State({ query, count }: { query: QueryState; count: number }) {
  if (query.isError)
    return (
      <p role="alert">
        تعذر تحميل البيانات <Button onClick={() => query.refetch()}>إعادة المحاولة</Button>
      </p>
    );
  if (query.isLoading) return <p role="status">جارٍ التحميل…</p>;
  if (!count) return <p>لا توجد سجلات مطابقة</p>;
  return null;
}
const box = "space-y-4 rounded-xl border bg-card p-4";
const bar = "flex flex-wrap items-center gap-2";
function usePage() {
  const [page, go] = useState(0),
    [term, setTerm] = useState("");
  const q = useDebouncedValue(term.trim());
  const input = (placeholder: string) => (
    <Input
      className="max-w-lg"
      value={term}
      placeholder={placeholder}
      onChange={(e) => {
        setTerm(e.target.value);
        go(0);
      }}
    />
  );
  return { page, go, q, input };
}
export function Expiries() {
  const { page, go, q, input } = usePage();
  const [range, setRange] = useState(0),
    [kind, type] = useState(""),
    [dept, department] = useState("");
  const filters = useDebouncedValue(kind + "|" + dept);
  const query = useQuery({
    queryKey: ["employees", "expiries", page, q, range, filters],
    queryFn: async () => {
      const [k, d] = filters.split("|");
      let req = db
        .from("personnel_expiries")
        .select("*", { count: "exact" })
        .lte("remaining", [60, -1, 7, 30, 60][range]);
      if (range >= 2) req = req.gte("remaining", [0, 0, 0, 8, 31][range]);
      if (k) req = req.ilike("item", "%" + k + "%");
      if (d) req = req.ilike("department_name", "%" + d + "%");
      if (q) req = req.or(search(["full_name", "employee_no", "item"], q));
      const res = await req
        .order("remaining")
        .order("id")
        .order("item")
        .range(page * 50, page * 50 + 49);
      if (res.error) throw res.error;
      return res;
    },
  });
  return (
    <div className={box}>
      <h2 className="font-semibold">انتهاءات الموظفين المستمرين بالعمل</h2>
      <div className={bar}>
        {[
          "كل التنبيهات (٦٠ يوماً)",
          "منتهي",
          "خلال ٧ أيام",
          "٨ إلى ٣٠ يوماً",
          "٣١ إلى ٦٠ يوماً",
        ].map((s, i) => (
          <Button
            key={s}
            variant={range === i ? "default" : "outline"}
            onClick={() => {
              setRange(i);
              go(0);
            }}
          >
            {s}
          </Button>
        ))}
      </div>
      <div className={bar}>
        {input("بحث بالاسم أو الرقم أو البند")}
        <Input
          className="w-44"
          placeholder="نوع البند"
          value={kind}
          onChange={(e) => {
            type(e.target.value);
            go(0);
          }}
        />
        <Input
          className="w-44"
          placeholder="القسم"
          value={dept}
          onChange={(e) => {
            department(e.target.value);
            go(0);
          }}
        />
      </div>
      <State query={query} count={query.data?.count ?? 0} />
      <div className="overflow-auto">
        <table className="w-full text-start">
          <thead>
            <tr>
              {["الموظف", "القسم", "البند", "تاريخ الانتهاء", "المتبقي"].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {query.data?.data.map((r, i) => (
              <tr className="border-t" key={i}>
                <td>
                  {r.full_name} · {r.employee_no}
                </td>
                <td>{r.department_name}</td>
                <td>{r.item}</td>
                <td>{r.expires}</td>
                <td className={r.remaining < 0 ? "text-destructive" : "font-bold"}>
                  {r.remaining < 0
                    ? "منتهي منذ " + -r.remaining + " يوم"
                    : r.remaining === 0
                      ? "اليوم"
                      : r.remaining + " يوم"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} go={go} count={query.data?.count ?? 0} />
    </div>
  );
}
export function Books({ mark }: { mark: (ids: string[]) => void }) {
  const { page, go, q, input } = usePage();
  const [chosen, set] = useState<string[]>([]),
    [term, find] = useState(""),
    [person, pick] = useState(""),
    [form, show] = useState(false);
  const word = useDebouncedValue(term.trim());
  const picker = useQuery({
    queryKey: ["employees", "book-picker", word],
    enabled: form && word.length >= 2,
    queryFn: async () => {
      const r = await db
        .from("personnel_register")
        .select("id,employee_no,full_name")
        .or(search(["full_name", "employee_no"], word))
        .limit(20);
      if (r.error) throw r.error;
      return r.data;
    },
  });
  async function load(start: number, n: number, only = false) {
    let req = db.from("personnel_books").select("*", { count: "exact" });
    if (q && !only)
      req = req.or(search(["full_name", "number", "issued", "position", "category"], q));
    if (only) req = req.in("ref", chosen);
    const r = await req
      .order("issued", { ascending: false, nullsFirst: false })
      .order("ref")
      .range(start, start + n - 1);
    if (r.error) throw r.error;
    return r;
  }
  const query = useQuery({
    queryKey: ["employees", "books", q, page],
    queryFn: () => load(page * 50, 50),
  });
  const cols = ["full_name", "number", "issued", "position", "category", "notes"] as const;
  const titles = [
    "اسم الموظف",
    "رقم الصادر",
    "التاريخ",
    "الصفة الوظيفية",
    "نوع الصادر",
    "تفاصيل الرقم الصادر",
  ];
  const download = useMutation({
    mutationFn: async (only: boolean) => {
      if (only && chosen.length > 250) throw Error();
      const rows = only
        ? (await load(0, 250, true)).data
        : await allRows(async (i) => (await load(i, 250)).data);
      await excel([titles, ...rows.map((r) => cols.map((k) => r[k]))], "كتب الصادر");
    },
    onError: () => toast.error("تعذر تصدير الصادر"),
  });
  const add = useMutation({
    mutationFn: async (f: FormData) => {
      const val = (k: string) => String(f.get(k) || "").trim();
      const res = await db
        .from("personnel_archive")
        .insert({
          kind: "book",
          employee_id: person,
          title: val("position"),
          number: val("number"),
          issued: val("issued"),
          category: val("category"),
          notes: val("notes"),
        });
      if (res.error) throw res.error;
    },
    onError: () => toast.error("تعذر حفظ رقم الصادر"),
    onSuccess: () => {
      show(false);
      pick("");
      find("");
      query.refetch();
      toast.success("تمت إضافة الكتاب");
    },
  });
  return (
    <div className={box}>
      <h2 className="font-bold">أرقام كتب الصادر · تشمل قرارات التعيين تلقائياً</h2>
      <div className={bar}>
        <Button onClick={() => show(!form)}>{form ? "إلغاء" : "إضافة رقم صادر"}</Button>
        <Button
          disabled={!chosen.length}
          onClick={async () => {
            try {
              const data = (await load(0, 250, true)).data;
              if (data.length !== chosen.length) throw Error();
              mark([...new Set(data.map((x) => x.id))]);
            } catch {
              toast.error("تعذر تحميل التحديد، اختر ٢٥٠ كتاباً أو أقل");
            }
          }}
        >
          إضافة المحدد للإضافات الأخيرة
        </Button>
        <Button
          variant="outline"
          disabled={download.isPending}
          onClick={() => download.mutate(false)}
        >
          تصدير الكل إلى Excel
        </Button>
        <Button
          variant="outline"
          disabled={!chosen.length || download.isPending}
          onClick={() => download.mutate(true)}
        >
          تصدير المحدد ({chosen.length})
        </Button>
      </div>
      {form && (
        <form
          className="grid gap-3 md:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(new FormData(e.currentTarget));
          }}
        >
          <Input
            placeholder="ابحث بحرفين أو أكثر"
            value={term}
            onChange={(e) => {
              find(e.target.value);
              pick("");
            }}
          />
          <select
            required
            className="bg-card"
            aria-label="الموظف"
            value={person}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">{picker.isError ? "تعذر البحث" : "اختر الموظف"}</option>
            {picker.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name} · {p.employee_no}
              </option>
            ))}
          </select>
          {cols.slice(1).map((k, i) => (
            <label key={k}>
              {titles[i + 1]}
              <Input name={k} required={k !== "notes"} type={k === "issued" ? "date" : "text"} />
            </label>
          ))}
          <Button disabled={add.isPending}>حفظ</Button>
        </form>
      )}
      <div className={bar}>
        {input("بحث بالاسم أو رقم الصادر أو التاريخ أو الصفة")}
        <Button variant="outline" onClick={() => set(query.data?.data.map((r) => r.ref) ?? [])}>
          تحديد الصفحة
        </Button>
        <Button variant="outline" onClick={() => set([])}>
          إلغاء التحديد
        </Button>
      </div>
      <State query={query} count={query.data?.count ?? 0} />
      <div className="overflow-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th>تحديد</th>
              {titles.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {query.data?.data.map((r) => (
              <tr key={r.ref}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={r.full_name}
                    checked={chosen.includes(r.ref)}
                    onChange={(e) =>
                      set(e.target.checked ? [...chosen, r.ref] : chosen.filter((x) => x !== r.ref))
                    }
                  />
                </td>
                {cols.map((k) => (
                  <td key={k}>{r[k]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} go={go} count={query.data?.count ?? 0} />
    </div>
  );
}

export function Archive({ user }: { user: string }) {
  const { page, go, q, input } = usePage();
  const [folder, choose] = useState(""),
    [layout, setLayout] = useState("جدول"),
    [category, filter] = useState(""),
    [desc, sort] = useState(true);
  const cat = useDebouncedValue(category);
  const bucket = supabase.storage.from("personnel-archive");
  const query = useQuery({
    queryKey: ["employees", "archive", user, page, q, folder, cat, desc, layout],
    queryFn: async () => {
      let req = db.from("personnel_archive").select("*", { count: "exact" }).neq("kind", "book");
      if (folder) req = req.eq("folder_id", folder);
      if (cat) req = req.ilike("category", "%" + cat + "%");
      if (q) req = req.or(search(["title", "number", "category", "notes"], q));
      const r = await req
        .order(layout === "سجل النشاط" ? "created_at" : "issued", { ascending: !desc })
        .order("id")
        .range(page * 50, page * 50 + 49);
      if (r.error) throw r.error;
      return r;
    },
  });
  const add = useMutation({
    mutationFn: async (f: FormData) => {
      const val = (k: string) => String(f.get(k) || "").trim();
      if (val("folder")) {
        const r = await db
          .from("personnel_archive")
          .insert({ kind: "folder", title: val("folder") });
        if (r.error) throw r.error;
        return;
      }
      const files = [...f.getAll("files"), ...f.getAll("directory")].filter(
        (f): f is File => f instanceof File && !!f.name,
      );
      if (!files.length) throw Error("اختر ملفاً أو مجلداً");
      for (const file of files)
        if (
          !file.size ||
          file.size > 20971520 ||
          !["image/png", "image/jpeg", "application/pdf"].includes(file.type)
        )
          throw Error("اختر ملفات PDF أو PNG أو JPG لغاية ٢٠ ميغابايت للملف");
      let done = 0;
      for (const file of files) {
        const path = user + "/" + crypto.randomUUID();
        const up = await bucket.upload(path, file, { contentType: file.type });
        if (up.error) throw Error("توقف الرفع بعد " + done + " ملفات");
        const r = await db
          .from("personnel_archive")
          .insert({
            kind: "document",
            title: [val("title"), file.webkitRelativePath || file.name].filter(Boolean).join(" · "),
            path,
            folder_id: folder || null,
            issued: val("issued"),
            number: val("number"),
            notes: val("notes"),
            category: val("category"),
          });
        if (r.error) {
          await bucket.remove([path]);
          throw Error("تعذر تسجيل الملف بعد " + done + " ملفات");
        }
        done++;
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "تعذر الحفظ"),
    onSettled: () => query.refetch(),
    onSuccess: () => toast.success("تم الحفظ"),
  });
  async function download(path: string) {
    const r = await bucket.createSignedUrl(path, 60);
    if (r.error) return toast.error("تعذر فتح الملف");
    window.open(r.data.signedUrl, "_blank", "noopener,noreferrer");
  }
  return (
    <div className={box}>
      <h2 className="font-bold">مستندات عامة شعبة شؤون الموظفين</h2>
      <Scan />
      <details>
        <summary className="cursor-pointer">إضافة حافظة جديدة</summary>
        <form
          className={bar}
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            add.mutate(new FormData(f), { onSuccess: () => f.reset() });
          }}
        >
          <Input name="folder" placeholder="اسم الحافظة" required className="max-w-sm" />
          <Button disabled={add.isPending}>إضافة</Button>
        </form>
      </details>
      <details>
        <summary className="cursor-pointer">إضافة ملف / كتاب جديد · رفع متعدد</summary>
        <form
          className="grid gap-3 py-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            add.mutate(new FormData(f), { onSuccess: () => f.reset() });
          }}
        >
          {["title", "number", "category", "notes"].map((k, i) => (
            <Input
              key={k}
              name={k}
              placeholder={["العنوان", "رقم الكتاب", "التصنيف", "الموظف والملاحظات"][i]}
            />
          ))}
          <label>
            تاريخ الإصدار
            <Input required name="issued" type="date" />
          </label>
          <Input type="file" name="files" accept=".pdf,.jpg,.jpeg,.png" multiple />
          <label>
            رفع مجلد
            <Input type="file" name="directory" {...{ webkitdirectory: "" }} multiple />
          </label>
          <Button disabled={add.isPending}>{add.isPending ? "جارٍ الرفع" : "رفع الملفات"}</Button>
        </form>
      </details>
      <div className={bar}>
        <Button
          variant="outline"
          onClick={() => {
            choose("");
            go(0);
          }}
        >
          كافة الحافظات
        </Button>
        {input("بحث بالعنوان أو رقم الكتاب أو الملاحظات")}
        <Input
          className="w-40"
          placeholder="التصنيف"
          value={category}
          onChange={(e) => {
            filter(e.target.value);
            go(0);
          }}
        />
        <Button
          variant="outline"
          onClick={() => {
            sort(!desc);
            go(0);
          }}
        >
          {desc ? "الأحدث أولاً" : "الأقدم أولاً"}
        </Button>
        {["جدول", "قائمة", "شبكة", "سجل النشاط"].map((l) => (
          <Button
            variant={layout === l ? "default" : "outline"}
            key={l}
            onClick={() => {
              setLayout(l);
              go(0);
            }}
          >
            {l}
          </Button>
        ))}
      </div>
      <State query={query} count={query.data?.count ?? 0} />
      <div className={layout === "شبكة" ? "grid gap-3 sm:grid-cols-3" : "space-y-2"}>
        {query.data?.data.map((r) => (
          <article
            key={r.id}
            className={
              "rounded-lg border p-3 break-words " +
              (layout === "جدول" ? "grid sm:grid-cols-4" : "")
            }
          >
            <button
              className="text-start font-bold text-primary"
              onClick={() => {
                if (r.path) void download(r.path);
                else {
                  choose(r.id);
                  go(0);
                }
              }}
            >
              {r.kind === "folder" ? "حافظة · " : ""}
              {r.title}
            </button>
            <p>
              {r.number} · {r.issued}
            </p>
            <p>{r.category}</p>
            <p>{r.notes}</p>
            {layout === "سجل النشاط" && (
              <small>
                أضيف بواسطة {r.created_by} في {r.created_at}
              </small>
            )}
          </article>
        ))}
      </div>
      <Pager page={page} go={go} count={query.data?.count ?? 0} />
    </div>
  );
}
export function Guide() {
  const [general, topic] = useState(false);
  return (
    <div className={box}>
      <h2 className="font-bold">تعليمات قاعدة البيانات الشاملة للموظفين</h2>
      <div className={bar}>
        <Button variant={general ? "outline" : "default"} onClick={() => topic(false)}>
          تعليمات حول الأعمدة وعملها (٣)
        </Button>
        <Button variant={general ? "default" : "outline"} onClick={() => topic(true)}>
          تعليمات عامة (١)
        </Button>
      </div>
      {!general ? (
        <ol className="list-inside list-decimal space-y-2">
          <li>سجّل نوع الدورة وتاريخ الاستمارة بعد اكتمال أوراق الترشيح.</li>
          <li>
            يتابع المنسق الترشيح من طلبات التدريب. تظهر الترشيحات القائمة في حقل الترشيح وتنتقل
            الدورات المكتملة إلى سجل الدورات.
          </li>
          <li>
            اختر الأعمدة المرئية أو اكتب اسم العمود واضغط انتقال. انقر العنوان للترتيب. الفلاتر تبقى
            فعالة عند إخفاء العمود.
          </li>
        </ol>
      ) : (
        <>
          <p>
            راجع الهوية والرقم الوظيفي قبل الحفظ لمنع التكرار. يشمل التصدير كل النتائج المطابقة
            بالأعمدة الظاهرة. التراجع يخص تعديلات الخلايا في الجلسة الحالية.
          </p>
        </>
      )}
    </div>
  );
}

const mapping = {
  erp_no: "ID",
  id_no: "Employee Number",
  full_name: "Full Name",
  position: "Designation",
  salary_structure: "Salary Mode",
  department_name: "Department",
};
type Mapped = keyof typeof mapping;
const mapped = Object.keys(mapping) as Mapped[];
const compare = mapped.slice(2);
type Difference = {
  index: number;
  row: Person | null;
  name: string;
  state: string;
  changes: Partial<Record<Mapped, string>>;
};
export function Sync() {
  const { isAdmin } = useAuth(),
    qc = useQueryClient();
  const [sheet, setSheet] = useState<EmployeeWorkbook>(),
    [map, setMap] = useState(mapping);
  const [result, setResult] = useState<Difference[]>([]),
    [state, filter] = useState("الكل");
  const { page, go, q, input } = usePage();
  const check = useMutation({
    mutationFn: async () => {
      if (
        new Set(Object.values(map).filter(Boolean)).size !==
        Object.values(map).filter(Boolean).length
      )
        throw Error("لا تربط نفس العمود بأكثر من حقل");
      if (!sheet || !map.erp_no || !map.id_no || map.erp_no === map.id_no)
        throw Error("اختر عمودين مختلفين للمطابقة");
      const cells = sheet.rows.map((r) => (k: Mapped) => String(r[map[k]] ?? "").trim());
      const output: Difference[] = [];
      const seen = new Map<string, Difference>();
      for (let i = 0; i < cells.length; i += 20) {
        const batch = cells.slice(i, i + 20);
        const found = new Map<string, Person>();
        for (const key of ["erp_no", "id_no"] as const) {
          const values = batch.map((f) => f(key)).filter(Boolean);
          if (!values.length) continue;
          if (values.some((v) => v.length > 80 || /["\\,()]/.test(v)))
            throw Error("صيغة المعرّف غير صالحة");
          const res = await db.from("personnel_register").select("*").in(key, values).limit(250);
          if (res.error || res.data.length === 250) throw Error("تعذر التحقق من المعرّفات");
          for (const p of res.data) found.set(p.id, p);
        }
        for (const get of batch) {
          const hit = matchPerson([...found.values()], get("erp_no"), get("id_no"));
          const row = hit === "review" ? null : hit;
          const changes: Difference["changes"] = {};
          if (row)
            for (const key of compare)
              if (get(key) && get(key) !== (row[key] ?? "").trim()) changes[key] = get(key);
          const item: Difference = {
            index: output.length,
            row,
            name: get("full_name") || get("erp_no") || get("id_no"),
            changes,
            state: !hit
              ? "غير مطابق"
              : !row ||
                  !get("erp_no") ||
                  !get("id_no") ||
                  changes.full_name ||
                  changes.department_name
                ? "تحتاج مراجعة"
                : Object.keys(changes).length
                  ? "به تعديلات"
                  : "متطابق تماماً",
          };
          if (row) {
            const duplicate = seen.get(row.id);
            if (duplicate) {
              duplicate.state = "تحتاج مراجعة";
              item.state = "تحتاج مراجعة";
            }
            seen.set(row.id, item);
          }
          output.push(item);
        }
      }
      return output;
    },
    onSuccess: (rows) => {
      setResult(rows);
      go(0);
      filter("الكل");
    },
    onError: (e) => toast.error(e.message),
  });
  const apply = useMutation({
    mutationFn: async (d: Difference) => {
      if (!isAdmin || !d.row || d.state !== "به تعديلات") throw Error("راجع المطابقة");
      await update(d.row, {
        position: d.changes.position,
        salary_structure: d.changes.salary_structure,
      });
    },
    onSuccess: (_, d) => {
      mark(d, "تمت مزامنته");
      qc.invalidateQueries({ queryKey: ["employees"] });
      toast.success("تمت المزامنة");
    },
    onError: (e) => toast.error(e.message),
  });
  function mark(d: Difference, s: string) {
    setResult((a) => a.map((x) => (x.index === d.index ? { ...x, state: s } : x)));
  }
  const visible = result.filter(
    (d) =>
      (state === "الكل" || state === d.state) &&
      (!q ||
        [d.name, ...Object.values(d.changes), d.row?.id_no, d.row?.erp_no]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase())),
  );
  if (!isAdmin) return <p>رفع ملف ERP ومزامنته متاحان لمدير النظام فقط.</p>;
  return (
    <div className={box}>
      <h2 className="font-bold">مزامنة بيانات ERP</h2>
      <p>
        المعاينة محلية. يتطلب التنفيذ تطابق المعرّفين والاسم والقسم عند توفرهما. حدّث اختلافات
        الهوية والقسم من ملف الموظف.
      </p>
      <Input
        type="file"
        accept=".xlsx,.xls"
        disabled={check.isPending || apply.isPending}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          setResult([]);
          setSheet(undefined);
          if (!file) return;
          try {
            const { readEmployeesWorkbook } = await import("@/lib/excel-employees");
            const data = readEmployeesWorkbook(await file.arrayBuffer());
            if (!data.rows.length) throw Error();
            setSheet(data);
            setMap({
              ...mapping,
              ...Object.fromEntries(
                mapped.filter((k) => !data.headers.includes(mapping[k])).map((k) => [k, ""]),
              ),
            });
          } catch {
            toast.error("تعذرت قراءة الملف أو لا توجد صفوف");
          }
        }}
      />
      {sheet && (
        <>
          <p>
            {sheet.rows.length} صف · {sheet.headers.length} عمود
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {mapped.map((k) => (
              <label key={k}>
                {fields[k]}
                <select
                  className="block w-full rounded border bg-card p-2"
                  disabled={check.isPending || apply.isPending}
                  value={map[k]}
                  onChange={(e) => {
                    setMap({ ...map, [k]: e.target.value });
                    setResult([]);
                  }}
                >
                  <option value="">اختر العمود</option>
                  {sheet.headers.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <Button disabled={check.isPending || apply.isPending} onClick={() => check.mutate()}>
            {check.isPending ? "جارٍ الفحص" : "معاينة الفروقات"}
          </Button>
        </>
      )}
      {result.length > 0 && (
        <>
          <div className={bar}>
            {input("بحث في الفروقات")}
            {[
              "الكل",
              "به تعديلات",
              "متطابق تماماً",
              "تحتاج مراجعة",
              "غير مطابق",
              "تمت مزامنته",
              "متجاهل",
            ].map((s) => (
              <Button
                key={s}
                variant={state === s ? "default" : "outline"}
                onClick={() => {
                  filter(s);
                  go(0);
                }}
              >
                {s} ({s === "الكل" ? result.length : result.filter((d) => d.state === s).length})
              </Button>
            ))}
          </div>
          {visible.slice(page * 50, page * 50 + 50).map((d) => (
            <article key={d.index} className={bar}>
              <strong>{d.name}</strong>
              {d.state}
              {compare.map(
                (k) =>
                  d.changes[k] && (
                    <span key={k}>
                      {fields[k]} · {d.row?.[k]} ← {d.changes[k]}
                    </span>
                  ),
              )}
              {d.state === "به تعديلات" && (
                <Button
                  disabled={check.isPending || apply.isPending}
                  onClick={() => {
                    if (confirm("تطبيق التغييرات المعروضة على " + d.name + "؟")) apply.mutate(d);
                  }}
                >
                  اعتماد ومزامنة
                </Button>
              )}
              {["به تعديلات", "تحتاج مراجعة", "غير مطابق"].includes(d.state) && (
                <Button
                  disabled={apply.isPending}
                  variant="outline"
                  onClick={() => mark(d, "متجاهل")}
                >
                  تجاهل
                </Button>
              )}
            </article>
          ))}
          <Pager page={page} go={go} count={visible.length} />
        </>
      )}
    </div>
  );
}
