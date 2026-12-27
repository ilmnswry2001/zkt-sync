import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plane, BookOpen, Users, Plus, Pencil, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useDirectorySearch } from "@/hooks/use-directory-search";
import { todayInBaghdad } from "@/lib/date-time";
import { Grid, OperationsPage, Preview } from "@/components/OperationsSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

const sections = { watch: "متابعة الأجانب", visa: "الفيز", ticket: "تذاكر السفر" };
type Kind = keyof typeof sections;
const icons = { watch: Users, visa: BookOpen, ticket: Plane };
const labels: Record<string, string> = {
  cancelled: "ملغى",
  expired: "منتهي",
  soon: "ينتهي خلال 30 يوماً",
  valid: "ساري",
  missing: "بيانات ناقصة",
  future: "لم يبدأ",
  past: "موعد سابق",
  today: "موعد اليوم",
  return: "بانتظار موعد العودة",
  upcoming: "موعد قادم",
};
const add = { watch: "إضافة للمتابعة", visa: "تسجيل فيزة", ticket: "تسجيل تذكرة" };
const filters = {
  watch: ["expired", "soon", "missing", "valid"],
  visa: ["expired", "soon", "missing", "valid", "future"],
  ticket: ["today", "upcoming", "return", "past"],
};
type Person = { employee_id: string; full_name: string; employee_no: string };
type Entry = Person & {
  id: string | null;
  kind: Kind;
  reference: string;
  origin: string;
  visaMatch?: string;
  destination: string;
  starts: string | null;
  ends: string | null;
  notes: string;
  cancelled: boolean;
  revision: number | null;
  state: string;
  nationality: string | null;
  passport_expiry: string | null;
  residency_expiry: string | null;
  visa_expiry: string | null;
  deadline: string | null;
};
const db = supabase as any;
const size = 20;
function Badge({ state }: { state: string }) {
  const tone =
    state === "expired"
      ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
      : ["soon", "missing", "today"].includes(state)
        ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
        : state === "valid"
          ? "border-primary/30 bg-primary/10 text-primary"
          : "border-border bg-muted text-muted-foreground";
  return (
    <span className={"inline-block rounded-full border px-2.5 py-1 text-xs font-semibold " + tone}>
      {labels[state]}
    </span>
  );
}
function fields(r: Entry): [string, string | null][] {
  return r.kind === "watch"
    ? [
        ["الجنسية", r.nationality],
        ["انتهاء الجواز", r.passport_expiry],
        ["انتهاء الإقامة", r.residency_expiry],
        ["انتهاء الفيزة", r.visa_expiry],
      ]
    : r.kind === "visa"
      ? [
          ["رقم الفيزة", r.reference],
          ["الدولة", r.destination],
          ["بداية السريان", r.starts],
          ["نهاية السريان", r.ends],
        ]
      : [
          ["رقم التذكرة", r.reference],
          ["مسار السفر", r.origin + " ← " + r.destination],
          ["المغادرة", r.starts],
          ["العودة", r.ends],
          ["تطابق الفيزة",r.visaMatch ?? null],
        ];
}
function TravelSheet({ row: r }: { row: Entry }) {
  return (
    <OperationsPage
      title={
        r.kind === "ticket"
          ? "بيان رحلة موظف"
          : r.kind === "visa"
            ? "استمارة متابعة فيزة"
            : "بطاقة متابعة وثائق مقيم"
      }
      date={todayInBaghdad()}
      code={r.reference || r.employee_no}
      subject={r.full_name}
      status={labels[r.state]}
      metrics={[
        ["الرقم الوظيفي", r.employee_no],
        ["الجنسية", r.nationality],
        ["انتهاء الجواز", r.passport_expiry],
        ["انتهاء الإقامة", r.residency_expiry],
      ]}
      signatures={["الموظف", "مسؤول المتابعة", "الموارد البشرية"]}
    >
      <Grid
        title={sections[r.kind]}
        columns={["البيان", "القيمة"]}
        rows={
          r.kind === "watch"
            ? [
                ["انتهاء الفيزة المسجلة", r.visa_expiry],
                ["أقرب انتهاء معلوم", r.deadline],
              ]
            : fields(r)
        }
      />
      <div className="fleet-notes">
        <b>ملاحظات المتابعة</b>
        <p>{r.notes || "—"}</p>
      </div>
      <p>للمتابعة الداخلية فقط. هذا الكشف لا يحل محل وثائق السفر أو تأكيد الحجز.</p>
      <div className="fleet-line">الإجراء المطلوب</div>
    </OperationsPage>
  );
}

export function TravelRegister({ userId }: { userId: string }) {
  const [kind, setKind] = useState<Kind>("watch"),
    [search, setSearch] = useState(""),
    [state, setState] = useState(""),
    [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Entry | null | undefined>(undefined);
  const lookup = useDirectorySearch(search);
  const term = lookup.term;
  const ready = !search.trim() || lookup.valid;
  const list = useQuery({
    queryKey: ["employees", "travel", userId, kind, term, state, page],
    enabled: ready && !lookup.waiting,
    queryFn: async ({ signal }) => {
      let q = db.from("employee_travel_register").select("*", { count: "exact" }).eq("kind", kind);
      if (state) q = q.eq("state", state);
      for (const word of term.split(" ").filter(Boolean))
        q = q.or(
          ["full_name", "employee_no", "reference", "destination", "origin", "nationality"]
            .map((k) => k + ".ilike.%" + word + "%")
            .join(","),
        );
      const { data, error, count } = await q
        .order("deadline", { nullsFirst: false })
        .order("employee_id")
        .order("id")
        .range(page * size, page * size + size - 1)
        .abortSignal(signal);
      if (error) throw error;
      const entries=data as Entry[];
      if(kind==="ticket" && entries.length){
        const {data:visas,error:visaError}=await db.from("employee_travel_register")
          .select("employee_id,destination,starts,ends").eq("kind","visa").eq("cancelled",false)
          .in("employee_id",[...new Set(entries.map(e=>e.employee_id))]).limit(501).abortSignal(signal);
        for(const t of entries){
          t.visaMatch=t.cancelled?"ملغاة":visaError||!visas||visas.length>500?"تعذر التحقق":!t.starts?"تاريخ غير محدد":
            visas.some((v:Entry)=>v.employee_id===t.employee_id && v.destination.trim().toLowerCase()===t.destination.trim().toLowerCase()
              && v.starts && v.starts<=t.starts! && v.ends && v.ends>=(t.ends||t.starts!))
            ?"تطابق الوجهة والتواريخ فقط":"يلزم تدقيق الوجهة ومدة الفيزة";
        }
      }
      return { rows: entries, count: count as number };
    },
  });
  const rows = list.data?.rows ?? [];
  const title = sections[kind];
  const ok = ready && !lookup.waiting && list.isSuccess;
  return (
    <section dir="rtl" className="space-y-4">
      <div className="rounded-2xl border bg-gradient-to-l from-primary/10 via-card to-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-primary">شؤون الموظفين / وثائق السفر</p>
            <h2 className="mt-2 text-2xl font-bold">{title}</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
              {kind === "watch"
                ? "المتابعة حسب الإقامة أو الفيز التي بدأ سريانها أو الإضافة اليدوية. يظهر أحدث انتهاء لفيزة بدأت بسريان موثّق. الشرطة تعني أن التاريخ غير متوفر."
                : kind === "ticket"
                  ? "المواعيد حسب تاريخ بغداد. مرور موعد الرحلة لا يؤكد السفر."
                  : "سجّل التجديد بمرجع جديد للحفاظ على السجل السابق. يبدأ التنبيه قبل الانتهاء بثلاثين يوماً."}
            </p>
          </div>
          <Button onClick={() => setEdit(null)}>
            <Plus className="size-4" />
            {add[kind]}
          </Button>
        </div>
        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          {(Object.keys(sections) as Kind[]).map((k) => {
            const Icon = icons[k];
            return (
              <Button
                variant={kind === k ? "default" : "outline"}
                key={k}
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setSearch("");
                  setState("");
                  setPage(0);
                }}
              >
                <Icon className="size-4" />
                {sections[k]}
              </Button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 grow basis-60">
          <Search className="absolute right-3 top-3 size-4 text-muted-foreground" />
          <Input
            className="pr-10"
            aria-label="بحث السجل"
            placeholder="الاسم، الرقم، الجنسية أو الوجهة"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <select
          aria-label="حالة السجل"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setPage(0);
          }}
        >
          <option value="">كل الحالات</option>
          {[...filters[kind], "cancelled"].map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
        {ok && rows.length > 0 && (
          <Preview title="طباعة الصفحة">
            <OperationsPage
              title={title}
              date={todayInBaghdad()}
              code={"صفحة النتائج " + (page + 1)}
              subject={term || title}
              status={labels[state] || "كل الحالات"}
              metrics={[
                ["نتائج البحث", list.data?.count],
                ["سجلات هذه الصفحة", rows.length],
              ]}
              signatures={["مسؤول المتابعة", "الموارد البشرية"]}
            >
              <Grid
                title="سجل المتابعة"
                columns={["الموظف", ...fields(rows[0]).map((f) => f[0]), "الحالة"]}
                rows={rows.map((r) => [
                  r.full_name + " · " + r.employee_no,
                  ...fields(r).map((f) => f[1]),
                  labels[r.state],
                ])}
              />
            </OperationsPage>
          </Preview>
        )}
      </div>
      {!ready ? (
        <p>اكتب حرفين على الأقل</p>
      ) : lookup.waiting || list.isPending ? (
        <p role="status">جارٍ تحميل السجل…</p>
      ) : list.isError ? (
        <p role="alert">
          تعذّر تحميل السجل. تحقق من الصلاحية وتفعيل ترحيل السفر.{" "}
          <Button variant="outline" onClick={() => list.refetch()}>
            إعادة المحاولة
          </Button>
        </p>
      ) : (
        <>
          <div className="rounded-xl border bg-card">
            <div className="hidden grid-cols-[1.4fr_2fr_1fr_1fr] gap-3 rounded-t-xl bg-muted p-4 text-xs font-bold lg:grid">
              <span>الموظف</span>
              <span>تفاصيل الوثيقة</span>
              <span>الحالة</span>
              <span>الإجراء</span>
            </div>
            {rows.map((r) => (
              <div
                key={r.id ?? r.employee_id}
                className="grid items-center gap-3 border-b p-4 last:border-0 hover:bg-muted/30 lg:grid-cols-[1.4fr_2fr_1fr_1fr]"
              >
                <div className="min-w-0 break-words">
                  <b>{r.full_name}</b>
                  <p className="text-sm text-muted-foreground">
                    {r.employee_no} · {r.nationality || "—"}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  {fields(r).map(([k, v]) => (
                    <div key={k} className="min-w-0 [overflow-wrap:anywhere]">
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd>
                        <bdi>{v || "—"}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
                <div>
                  <Badge state={r.state} />
                  {r.notes && (
                    <p className="mt-2 whitespace-pre-wrap break-words text-xs">{r.notes}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  <Preview title="طباعة">
                    <TravelSheet row={r} />
                  </Preview>
                  <Button size="sm" variant="ghost" onClick={() => setEdit(r)}>
                    <Pencil className="size-3" />
                    {kind === "watch" ? "متابعة" : "تعديل"}
                  </Button>
                </div>
              </div>
            ))}
            {!rows.length && (
              <p className="p-8 text-center text-muted-foreground">لا توجد سجلات مطابقة</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
              السابق
            </Button>
            <span>
              {list.data.count} نتيجة · صفحة {page + 1}
            </span>
            <Button
              variant="outline"
              disabled={(page + 1) * size >= list.data.count}
              onClick={() => setPage(page + 1)}
            >
              التالي
            </Button>
          </div>
        </>
      )}
      {edit !== undefined && (
        <Editor kind={kind} row={edit} close={() => setEdit(undefined)} userId={userId} />
      )}
    </section>
  );
}

function Editor({
  kind,
  row,
  close,
  userId,
}: {
  kind: Kind;
  row: Entry | null;
  close: () => void;
  userId: string;
}) {
  const [person, setPerson] = useState<Person | null>(row),
    [search, setSearch] = useState(""),
    [warning, setWarning] = useState("");
  const lookup = useDirectorySearch(search),
    qc = useQueryClient();
  const matches = useQuery({
    queryKey: ["employees", "travel-picker", userId, lookup.term],
    enabled: !person && lookup.valid && !lookup.waiting,
    queryFn: async ({ signal }) => {
      const pattern = "%" + lookup.term + "%";
      const { data, error } = await supabase
        .from("employees")
        .select("employee_id:id,full_name,employee_no")
        .or("full_name.ilike." + pattern + ",employee_no.ilike." + pattern)
        .order("full_name")
        .limit(20)
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const val = (k: string) => String(form.get(k) ?? "").trim();
      if (!person) throw Error("اختر الموظف");
      const starts = val("starts") || null,
        ends = val("ends") || null;
      if (starts && ends && ends < starts) throw Error("تاريخ النهاية يسبق البداية");
      if (kind !== "watch" && (!val("reference") || !val("destination")))
        throw Error("أدخل الرقم والوجهة");
      if (
        kind === "ticket" &&
        (!starts ||
          !val("origin") ||
          val("origin").toLowerCase() === val("destination").toLowerCase())
      )
        throw Error("حدد تاريخ المغادرة ومحطتين مختلفتين");
      const payload = {
        employee_id: person.employee_id,
        kind,
        reference: val("reference"),
        origin: val("origin"),
        destination: val("destination"),
        starts,
        ends,
        notes: val("notes"),
        cancelled: form.has("cancelled"),
      };
      const table = db.from("employee_travel");
      const request = row?.id
        ? table
            .update({ ...payload, revision: row.revision! + 1 })
            .eq("id", row.id)
            .eq("revision", row.revision)
        : table.insert(payload);
      const { data, error } = await request.select("id").maybeSingle();
      if (error)
        throw Error(
          error.code === "23505"
            ? "السجل موجود لهذا الموظف. افتح السجل السابق لتعديله."
            : "تعذر الحفظ. تحقق من البيانات والصلاحية.",
        );
      if (!data) throw Error("تغيّر السجل أو الصلاحية. أعد فتح السجل قبل التعديل.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employees", "travel", userId] });
      toast.success("تم حفظ السجل");
      close();
    },
    onError: (e: Error) => {
      setWarning(e.message);
      qc.invalidateQueries({ queryKey: ["employees", "travel", userId] });
    },
  });
  const ticket = kind === "ticket";
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !save.isPending) close();
      }}
    >
      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-auto sm:max-w-xl">
        <DialogTitle>{row ? sections[kind] : add[kind]}</DialogTitle>
        <DialogDescription>
          {kind === "watch"
            ? "تُعدّل تواريخ الإقامة والجواز من ملف الموظف. إيقاف المتابعة لا يلغي وثائقه."
            : "يرتبط هذا السجل بالموظف المحدد فقط."}
        </DialogDescription>
        {person ? (
          <div className="rounded-xl border bg-primary/5 p-3">
            <b>
              {person.full_name} · {person.employee_no}
            </b>
            {!row && (
              <Button variant="ghost" onClick={() => setPerson(null)}>
                تغيير
              </Button>
            )}
          </div>
        ) : (
          <>
            <Input
              aria-label="البحث عن موظف"
              placeholder="اسم الموظف أو رقمه"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {!lookup.valid ? (
              "اكتب حرفين على الأقل"
            ) : lookup.waiting || matches.isPending ? (
              "جارٍ البحث…"
            ) : matches.isError ? (
              "تعذر البحث"
            ) : (
              <div className="max-h-52 overflow-auto">
                {matches.data.length
                  ? matches.data.map((p) => (
                      <button
                        type="button"
                        key={p.employee_id}
                        className="block w-full rounded-lg border-b p-3 text-start hover:bg-muted"
                        onClick={() => setPerson(p)}
                      >
                        {p.full_name} · {p.employee_no}
                      </button>
                    ))
                  : "لا توجد نتيجة"}
              </div>
            )}
          </>
        )}
        {person && (
          <form
            className="space-y-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              setWarning("");
              if (!save.isPending) save.mutate(new FormData(e.currentTarget));
            }}
          >
            {kind !== "watch" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label>
                  {ticket ? "رقم التذكرة" : "رقم الفيزة"}
                  <Input required maxLength={100} name="reference" defaultValue={row?.reference} />
                </label>
                {ticket && (
                  <label>
                    من
                    <Input required maxLength={150} name="origin" defaultValue={row?.origin} />
                  </label>
                )}
                <label>
                  {ticket ? "إلى" : "الدولة"}
                  <Input
                    required
                    maxLength={150}
                    name="destination"
                    defaultValue={row?.destination}
                  />
                </label>
                <label>
                  {ticket ? "تاريخ المغادرة" : "بداية السريان"}
                  <Input
                    type="date"
                    required={ticket}
                    name="starts"
                    defaultValue={row?.starts ?? ""}
                  />
                </label>
                <label>
                  {ticket ? "تاريخ العودة (اختياري)" : "انتهاء الفيزة"}
                  <Input type="date" name="ends" defaultValue={row?.ends ?? ""} />
                </label>
              </div>
            )}
            <label className="block">
              ملاحظات المتابعة
              <textarea
                name="notes"
                rows={3}
                maxLength={1500}
                defaultValue={row?.notes}
                className="block w-full rounded-lg border bg-background p-2"
              />
            </label>
            {row && (
              <label className="flex items-center gap-2">
                <input type="checkbox" name="cancelled" defaultChecked={row.cancelled} />
                {kind === "watch" ? "إيقاف المتابعة" : "تسجيل إلغاء الوثيقة"}
              </label>
            )}
            {warning && (
              <p role="alert" className="text-destructive">
                {warning}
              </p>
            )}
            <Button disabled={save.isPending} type="submit">
              {save.isPending ? "جارٍ الحفظ…" : "حفظ السجل"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
