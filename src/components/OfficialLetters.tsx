import { LetterReviewChain } from "./LetterReviewChain";
import { readWorkspaceName } from "@/lib/workspace-name";
import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MetricCard } from "./MetricCard";
import { LetterEditor, selectClass } from "./LetterEditor";
import { printPaper } from "@/lib/official-print";
import { Paper, Register } from "./OfficialPaper";
import {
  letters,
  type List,
  type Doc,
  type Detail,
  type Row,
  type Attachment,
  labels,
  kinds,
  money,
  stamp,
} from "@/lib/official-letters";
import { todayInBaghdad } from "@/lib/date-time";
import { sanitizeSpreadsheetRows } from "@/lib/spreadsheet-export";
import {
  Clock3,
  FileCheck2,
  Wallet,
  CheckCircle2,
  Inbox,
  Printer,
  Plus,
  Search,
  FileSpreadsheet,
  Paperclip,
  ChevronLeft,
  Upload,
  FileSignature,
} from "lucide-react";
import { toast } from "sonner";
const cards = [
  ["manager,ceo", "قيد الموافقة", Clock3, "warning"],
  ["approved", "معتمد", FileCheck2, "info"],
  ["posted", "مرحّل للرواتب", Wallet, "primary"],
  ["paid", "مصروف", CheckCircle2, "success"],
] as const;
const tabs = {
  pending: "وارد الإجراءات",
  incoming: "الواردة",
  sent: "الصادرة",
  all: "كل الكتب",
  archive: "الأرشيف",
};
function Status({ stage }: { stage: string }) {
  const color =
    stage === "rejected"
      ? "bg-destructive/10 text-destructive"
      : stage === "returned" || stage === "manager" || stage === "ceo"
        ? "bg-amber-500/10 text-amber-800 dark:text-amber-300"
        : stage === "paid" || stage === "approved"
          ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
          : "bg-primary/10 text-primary";
  return (
    <span
      className={
        "inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-current/20 px-3 py-1 text-xs font-bold " +
        color
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {labels[stage]}
    </span>
  );
}
function Review({
  configure,
  info,
  run,
  edit,
  busy,
}: {
  configure?: () => void;
  info: Detail;
  run: (a: string, p: object) => void;
  edit: (b: Doc) => void;
  busy: boolean;
}) {
  const [reason, set] = useState(""),
    [checked, confirm] = useState(false),
    [revision, show] = useState<Doc>();
  const { doc: b } = info;
  const [dept, pick] = useState(info.departments?.[0]);
  const action = info.pay ? "pay" : info.approve ? "approve" : dept ? "sign" : "";
  const acting = action || info.returnable;
  const decide = (a: string) =>
    run(a, { id: b.id, version: b.version, reason, dept, reconciled: checked });
  const paper = useRef<HTMLDivElement>(null);
  async function download(file: Attachment) {
    try {
      const data = await letters<Attachment>("file", { id: b.id, file: file.id });
      const link = document.createElement("a");
      link.download = data.filename;
      link.href = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(data.data!), (c) => c.charCodeAt(0))], { type: data.mime }),
      );
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
      toast.error(String(e));
    }
  }
  const display = revision ?? info.final ?? b;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Status stage={b.stage} />
        <div className="flex gap-2">
          {info.edit && <Button onClick={() => edit(b)}>تعديل وإصدار نسخة</Button>}
          <Button
            variant="outline"
            onClick={() => printPaper(paper.current!.firstElementChild as HTMLElement)}
          >
            <Printer />
            طباعة
          </Button>
        </div>
      </div>
      {!revision &&
        (b.stage === "manager" ||
          b.stage === "ceo" ||
          ["approved", "posted", "paid"].includes(b.stage)) && (
          <section
            className="space-y-3 rounded-xl border bg-card p-3 text-sm"
            aria-label="مسار الموافقات"
          >
            <ol className="grid grid-cols-2 gap-2">
              {["مدير القسم", "مدير الشركة"].map((name, index) => {
                const current = b.stage === (index === 0 ? "manager" : "ceo");
                const done = b.stage !== "manager" && (index === 0 || b.stage !== "ceo");
                return (
                  <li
                    key={name}
                    aria-current={current ? "step" : undefined}
                    className={`rounded-xl border p-3 ${current ? "border-amber-500/50 bg-amber-500/10" : done ? "border-primary/30 bg-primary/5" : "bg-muted/30"}`}
                  >
                    <b>
                      {index === 0 ? "١" : "٢"} · {name}
                    </b>
                    <div className="mt-1 text-xs">
                      {done ? "✓ تمت الموافقة" : current ? "بانتظار الموافقة" : "بعد موافقة القسم"}
                    </div>
                  </li>
                );
              })}
            </ol>
            {info.routing?.map((step, n) => {
              const names = step.reviewers.filter((x) => !x.reason).map((x) => x.name);
              return (
                <div className="break-words" key={n}>
                  <b>{b.stage === "ceo" ? "الموافقة النهائية" : step.department}</b>
                  <p className="mt-1 text-muted-foreground">
                    {names.length
                      ? "يكفي توقيع أحد المخوّلين · " + names.join("، ")
                      : "بانتظار تحديد المسؤول"}
                  </p>
                </div>
              );
            })}
            {(b.stage === "manager" || b.stage === "ceo") && (info.own || info.beneficiary) && (
              <p className="text-xs text-muted-foreground">
                {info.own ? "أنت مقدّم الكتاب" : "أنت مستفيد من الكتاب"}، لذلك يوقّع مسؤول آخر.
              </p>
            )}
            {b.stage === "posted" && <p>✓ رُحّل المستحق إلى الرواتب</p>}
            {b.stage === "paid" && <p>✓ تم الصرف</p>}
          </section>
        )}
      {!!info.gaps?.length && (
        <div
          role="status"
          className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
        >
          <strong>بانتظار تعيين مراجع مستقل</strong>
          <ul>
            {info.gaps.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <p>
            الكتاب محفوظ. يعيّن مدير النظام مراجعاً من خارج مقدّمي الكتاب والمستفيدين منه. لا حاجة
            لإعادة الإرسال.
          </p>
          {configure && (
            <Button size="sm" variant="outline" onClick={configure}>
              ضبط سلسلة الموافقات
            </Button>
          )}
        </div>
      )}
      {info.legacy && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-destructive"
        >
          تسوية سابقة مطابقة. أعد الطلب للتحقق من المبلغ.
        </div>
      )}
      {acting && !revision && (
        <div className="space-y-3 rounded-xl border bg-card p-4 text-sm">
          {dept && (info.departments?.length ?? 0) > 1 && (
            <select
              aria-label="القسم المطلوب توقيعه"
              className={selectClass}
              value={dept}
              onChange={(e) => pick(e.target.value)}
            >
              {info.departments?.map((d) => (
                <option value={d} key={d}>
                  {b.items.find((x) => x.dept === d)?.department}
                </option>
              ))}
            </select>
          )}
          {info.approve && b.kind !== "memo" && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => confirm(e.target.checked)}
              />
              راجعت مستندات Excel والتسويات السابقة وتحققت من عدم الصرف
            </label>
          )}
          {info.pay && (
            <p>تسجيل صرف تم فعلاً خارج المسير دون استقطاع قسط جديد. أدخل مرجع سند الصرف الفريد.</p>
          )}
          <Textarea
            placeholder={info.pay ? "مرجع سند الصرف" : "ملاحظة القرار · السبب مطلوب للإعادة والرفض"}
            value={reason}
            onChange={(e) => set(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {action && (
              <Button
                disabled={
                  busy ||
                  (info.pay && !reason.trim()) ||
                  (info.approve && (info.legacy || (b.kind !== "memo" && !checked)))
                }
                onClick={() => decide(action)}
              >
                {labels[action]}
              </Button>
            )}
            {!info.pay && (
              <Button
                variant="outline"
                disabled={busy || !reason.trim()}
                onClick={() => decide("return")}
              >
                إعادة للتعديل
              </Button>
            )}
            {action && !info.pay && (
              <Button
                variant="destructive"
                disabled={busy || !reason.trim()}
                onClick={() => decide("reject")}
              >
                رفض
              </Button>
            )}
          </div>
        </div>
      )}
      {revision && <Button onClick={() => show(undefined)}>عودة للإصدار الحالي</Button>}
      <div ref={paper} className="overflow-hidden rounded-xl border shadow-sm">
        <Paper doc={display} limited={info.limited} />
      </div>
      {display.files?.map((f) => (
        <Button key={f.id} variant="outline" className="max-w-full" onClick={() => download(f)}>
          <Paperclip />
          <span className="truncate">{f.filename}</span>
        </Button>
      ))}
      <details className="rounded-xl border p-4">
        <summary className="cursor-pointer font-bold">سجل القرارات والإصدارات</summary>
        <div className="mt-4 space-y-3 border-s-2 border-primary/25 ps-4">
          {" "}
          {b.events?.map((e) => (
            <div key={e.id} className="relative text-sm">
              <span className="absolute -start-[22px] top-1 size-2.5 rounded-full bg-primary ring-4 ring-card" />
              <b>
                {labels[e.action]} · {e.signer}
              </b>{" "}
              {b.items.find((i) => i.dept === e.dept)?.department}
              <div className="text-xs text-muted-foreground">
                {stamp(e.at)} · إصدار {e.version}
                {!info.limited &&
                  ["draft", "submit"].includes(e.action) &&
                  e.version !== b.version && (
                    <button
                      className="ms-2 underline"
                      onClick={() =>
                        letters<Doc>("revision", { id: b.id, event: e.id })
                          .then(show)
                          .catch((e) => toast.error(e.message))
                      }
                    >
                      عرض النسخة السابقة
                    </button>
                  )}
              </div>
              {e.reason && <p className="break-words">{e.reason}</p>}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
export function OfficialLetters({
  payroll = false,
  initialMonth = "",
}: {
  payroll?: boolean;
  initialMonth?: string;
}) {
  const { user } = useAuth(),
    client = useQueryClient(),
    today = todayInBaghdad();
  const employee =
    !payroll && typeof location !== "undefined"
      ? new URLSearchParams(location.search).get("employee")
      : null;
  const [tab, choose] = useState(payroll || employee ? "all" : "pending"),
    [page, go] = useState(0),
    [filters, filter] = useState({
      month: initialMonth,
      kind: "",
      stage: "",
      q: "",
      department: "",
    });
  const [id, open] = useState(() =>
      typeof location !== "undefined" && !payroll && /^#[a-f0-9-]{36}$/.test(location.hash)
        ? location.hash.slice(1)
        : "",
    ),
    [draft, write] = useState<Doc>();
  const [register, prepare] = useState<Row[]>(),
    [legacy, imported] = useState<Record<string, unknown>[]>();
  const params = {
    ...filters,
    month: filters.month ? filters.month + "-01" : null,
    employee,
    tab: tab === "settings" ? "pending" : tab,
    payroll,
    page,
    q: useDebouncedValue(filters.q),
    department: useDebouncedValue(filters.department),
  };
  const update = (f: Partial<typeof filters>) => {
    go(0);
    filter({ ...filters, ...f });
  };
  const list = useQuery({
    queryKey: ["letters", user?.id, params],
    queryFn: () => letters<List>("list", params),
    retry: false,
    enabled: !!user,
    refetchInterval: 90000,
  });
  const detail = useQuery({
    queryKey: ["letters", user?.id, id],
    queryFn: () => letters<Detail>("detail", { id }),
    enabled: !!id && !!user && !draft,
    retry: false,
  });
  const close = () => {
    open("");
    write(undefined);
    prepare(undefined);
    imported(undefined);
    if (location.hash && !payroll)
      history.replaceState(history.state, "", location.pathname + location.search);
  };
  const mutation = useMutation({
    mutationFn: ({ action, p }: { action: string; p: object }) => letters(action, p),
    onSuccess: (result, x) => {
      close();
      toast.success(x.action === "submit" ? "تم تسجيل الكتاب للمراجعة" : "تم حفظ الإجراء");
      for (const key of ["letters", "operational-alerts", "payroll"])
        void client.invalidateQueries({ queryKey: [key] });
      if (x.action === "submit" && typeof result === "string") {
        client.removeQueries({ queryKey: ["letters", user?.id, result], exact: true });
        open(result);
      }
      if (!payroll && ["draft", "submit"].includes(x.action)) {
        choose("sent");
        update({ stage: "" });
      }
    },
    onError: (e) => toast.error(e.message),
  });
  const run = (action: string, p: object) => mutation.mutate({ action, p });
  const start = () => {
    const due = (filters.month || today.slice(0, 7)) + "-01";
    write({
      request: crypto.randomUUID(),
      organization: readWorkspaceName(),
      stage: "draft",
      kind: payroll ? "bonus" : "memo",
      title: "",
      subject: "",
      body: "",
      destination: "مدير الشركة",
      issued: today,
      due,
      target: due,
      notes: "",
      separate: false,
      items: [],
      files: [],
    });
  };
  const output = useMutation({
    mutationFn: async (print: boolean) => {
      const result = await letters<List>("list", { ...params, export: true, page: 0 });
      const rows = result.rows;
      if (result.count !== list.data?.count || result.total !== list.data?.total)
        throw Error("تغيّرت القائمة. حدّثها وحاول مجدداً");
      if (print) {
        prepare(rows);
        return;
      }
      const XLSX = await import("xlsx"),
        wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          sanitizeSpreadsheetRows(
            rows.map((x) => ({
              الرقم: x.serial,
              العنوان: x.title,
              النوع: kinds[x.kind],
              الشهر: x.due,
              الصرف: x.separate ? "مستقل" : x.target,
              الموظف: x.name,
              الرقم_الوظيفي: x.emp_no,
              القسم: x.department,
              الحالة: labels[x.stage],
              "المبلغ د.ع": x.amount,
            })),
          ),
        ),
        "الملحق",
      );
      XLSX.writeFile(wb, "ملحق-" + today + ".xlsx");
    },
    onError: (e) => toast.error(e.message),
  });
  const sheet = useRef<HTMLDivElement>(null);
  const data = list.data;
  return (
    <section dir="rtl" className="min-w-0 space-y-4">
      {employee && (
        <a className="text-primary underline" href="/official-letters">
          كتب الموظف المحدد · العودة لكل الكتب
        </a>
      )}
      <header className="operations-banner flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-900 p-5 text-white sm:p-6">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-teal-500/25 bg-teal-500/10 p-3">
            <FileSignature className="size-6 text-teal-700 dark:text-teal-300" />
          </div>
          <div>
            <p className="mb-1 text-xs opacity-80">
              {payroll ? "المالية  /  الرواتب" : "الإدارة  /  المراسلات"}
            </p>
            <h1 className="text-xl font-bold">
              {payroll ? "ملحق الرواتب والإضافات" : "الكتب والموافقات الإلكترونية"}
            </h1>
          </div>
        </div>
        {data?.canCreate && (
          <Button onClick={start}>
            <Plus />
            {payroll ? "إنشاء ملحق" : "إنشاء كتاب"}
          </Button>
        )}
      </header>
      {payroll ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {cards.map(([stage, title, icon, tone]) => (
            <button
              key={stage}
              className={
                "min-w-0 rounded-xl text-start " +
                (filters.stage === stage ? "ring-2 ring-primary" : "")
              }
              onClick={() => update({ stage: filters.stage === stage ? "" : stage })}
            >
              <MetricCard
                title={title}
                tone={tone}
                icon={icon}
                loading={list.isLoading}
                value={
                  data
                    ? money(stage.split(",").reduce((s, x) => s + Number(data.stats?.[x] ?? 0), 0))
                    : "—"
                }
                detail="دينار عراقي"
              />
            </button>
          ))}
        </div>
      ) : (
        <nav aria-label="صناديق الكتب" className="flex gap-1 overflow-auto rounded-xl bg-muted p-1">
          {Object.entries(
            data?.admin
              ? { ...tabs, tracking: "متابعة المعلّق", settings: "سلسلة الموافقات" }
              : tabs,
          ).map(([k, v]) => (
            <Button
              aria-pressed={tab === k}
              key={k}
              variant={tab === k ? "default" : "ghost"}
              onClick={() => {
                choose(k);
                update(
                  k === "tracking"
                    ? { stage: "", q: "", department: "", month: "", kind: "" }
                    : { stage: "" },
                );
              }}
            >
              {k === "pending" && <Inbox />}
              {v}
            </Button>
          ))}
        </nav>
      )}
      {tab === "settings" ? (
        data?.admin ? (
          <LetterReviewChain />
        ) : (
          <p>{list.error?.message ?? "جارٍ التحقق من الصلاحيات…"}</p>
        )
      ) : (
        <div className="space-y-4 rounded-xl border bg-card p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
            <div className="relative">
              <Search className="absolute right-3 top-3 size-4 text-muted-foreground" />
              <Input
                className="pr-9"
                placeholder="اسم الموظف، رقمه أو عنوان الكتاب"
                value={filters.q}
                onChange={(e) => update({ q: e.target.value })}
              />
            </div>
            <Input
              placeholder="القسم"
              value={filters.department}
              onChange={(e) => update({ department: e.target.value })}
            />
            <Input
              aria-label="شهر الاستحقاق"
              type="month"
              value={filters.month}
              onChange={(e) => update({ month: e.target.value })}
            />
            <select
              aria-label="نوع الكتاب"
              className={selectClass}
              value={filters.kind}
              onChange={(e) => update({ kind: e.target.value })}
            >
              <option value="">كل الأنواع</option>
              {Object.keys(kinds)
                .filter((k) => !payroll || k !== "memo")
                .map((k) => (
                  <option key={k} value={k}>
                    {kinds[k]}
                  </option>
                ))}
            </select>
            <select
              aria-label="الحالة"
              className={selectClass}
              value={filters.stage}
              onChange={(e) => update({ stage: e.target.value })}
            >
              <option value="">كل الحالات</option>
              <option value="manager,ceo">قيد الموافقة</option>
              {[
                "draft",
                "manager",
                "ceo",
                "approved",
                "posted",
                "paid",
                "returned",
                "rejected",
              ].map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">
              {data ? data.count + " كتاب" : "سجل الكتب"}{" "}
              {payroll && data && (
                <span className="text-primary"> · {money(data.total ?? 0)} د.ع</span>
              )}
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => update({ q: "", department: "", kind: "", stage: "", month: "" })}
              >
                مسح الفلاتر
              </Button>
              {payroll && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!data?.count || output.isPending}
                    onClick={() => output.mutate(false)}
                  >
                    <FileSpreadsheet />
                    Excel
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!data?.count || output.isPending}
                    onClick={() => output.mutate(true)}
                  >
                    <Printer />
                    الكشف
                  </Button>
                  {data?.finance && (
                    <Button variant="outline" size="sm" onClick={() => imported([])}>
                      <Upload />
                      تسويات قديمة
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {list.isLoading ? (
            <div role="status" className="animate-pulse rounded-xl bg-muted p-8">
              جارٍ تحميل الكتب…
            </div>
          ) : list.error ? (
            <p role="alert" className="text-destructive">
              {list.error.message}{" "}
              <Button variant="outline" onClick={() => list.refetch()}>
                إعادة المحاولة
              </Button>
            </p>
          ) : !data?.rows.length ? (
            <div className="grid justify-items-center gap-2 py-12 text-sm text-muted-foreground">
              <Inbox size={32} />
              {tab === "pending" ? "لا توجد كتب تنتظر إجراءك ضمن التصفية" : "لا توجد كتب مطابقة"}
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      {[
                        "الكتاب والمرجع",
                        "المستفيدون",
                        "النوع",
                        "الاستحقاق",
                        "المبلغ د.ع",
                        "الحالة",
                        "الإجراء",
                      ].map((t) => (
                        <TableHead key={t} className="text-start">
                          {t}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.rows.map((x) => (
                      <TableRow key={x.id} className="cursor-pointer" onClick={() => open(x.id)}>
                        <TableCell className="max-w-52 whitespace-normal break-words">
                          <strong>{x.title}</strong>
                          <small className="block text-muted-foreground">#{x.serial}</small>
                        </TableCell>
                        <TableCell>{x.qty === 1 ? x.name : x.qty + " موظف"}</TableCell>
                        <TableCell>{kinds[x.kind]}</TableCell>
                        <TableCell>{x.due.slice(0, 7)}</TableCell>
                        <TableCell className="font-bold tabular-nums">
                          {x.kind === "memo" ? "—" : money(x.amount)}
                        </TableCell>
                        <TableCell>
                          <Status stage={x.stage} />
                        </TableCell>
                        <TableCell>
                          <Button size="sm" variant="outline">
                            {x.needs_routing ? "تعيين مراجع" : x.pending ? "مراجعة" : "عرض"}
                            <ChevronLeft />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="space-y-2 md:hidden">
                {data.rows.map((x) => (
                  <button
                    key={x.id}
                    className="grid w-full gap-2 break-words rounded-xl border p-3 text-start text-sm"
                    onClick={() => open(x.id)}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Status stage={x.stage} />
                      {x.needs_routing && <span>تعيين مراجع</span>}
                      <strong>{x.kind !== "memo" && money(x.amount) + " د.ع"}</strong>
                    </div>
                    <b>
                      #{x.serial} · {x.title}
                    </b>
                    <div className="text-muted-foreground">
                      {x.qty === 1 ? x.name : x.qty + " موظف"} · {kinds[x.kind]} ·{" "}
                      {x.due.slice(0, 7)}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
          {data && data.count > 20 && (
            <div className="flex justify-between">
              <Button disabled={!page} onClick={() => go(page - 1)}>
                السابق
              </Button>
              {page + 1} / {Math.ceil(data.count / 20)}
              <Button disabled={(page + 1) * 20 >= data.count} onClick={() => go(page + 1)}>
                التالي
              </Button>
            </div>
          )}
        </div>
      )}
      <Sheet
        open={!!(id || draft || register || legacy)}
        onOpenChange={(v) => {
          if (!v && !mutation.isPending) close();
        }}
      >
        <SheetContent
          side="left"
          dir="rtl"
          className="w-full overflow-y-auto p-4 sm:max-w-3xl sm:p-6"
        >
          <SheetTitle>
            {draft
              ? "تحرير الكتاب"
              : legacy
                ? "استيراد تسويات سابقة"
                : register
                  ? "كشف الملحق"
                  : "تفاصيل الكتاب"}
          </SheetTitle>
          <SheetDescription className="mb-5">
            {draft
              ? "راجع بيانات المستفيدين والمبالغ قبل الإرسال"
              : legacy
                ? "سجل للمطابقة فقط، لا يُضاف إلى الرواتب"
                : "المستندات والاعتمادات ضمن نطاق صلاحيتك"}
          </SheetDescription>
          {legacy ? (
            <div className="space-y-4 text-sm">
              <p>الورقة الأولى · عناوين الأعمدة بالترتيب</p>
              <p dir="ltr">number | month | kind | amount | ref</p>
              <p>
                الرقم الوظيفي كنص، الشهر مثل 2026-11، النوع bonus أو difference أو other، المبلغ
                بالدينار، مرجع الصرف. حتى 500 صف.
              </p>
              <Input
                type="file"
                accept=".xlsx"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  imported([]);
                  try {
                    if (file.size > 4194304) throw Error("الحد 4 ميغابايت");
                    const XLSX = await import("xlsx");
                    const wb = XLSX.read(await file.arrayBuffer(), { sheetRows: 502 });
                    const rows = XLSX.utils.sheet_to_json<Record<string, string>>(
                      wb.Sheets[wb.SheetNames[0]],
                      { raw: false },
                    );
                    if (
                      !rows.length ||
                      rows.length > 500 ||
                      rows.some(
                        (x) =>
                          !x.number ||
                          !x.ref ||
                          !/^\d{4}-(0[1-9]|1[0-2])$/.test(x.month) ||
                          !["bonus", "difference", "other"].includes(x.kind) ||
                          !/^\d+$/.test(x.amount?.replaceAll(",", "")),
                      )
                    )
                      throw Error("تحقق من عناوين الأعمدة والقيم وعدد الصفوف");
                    imported(
                      rows.map((x) => ({
                        ...x,
                        month: x.month + "-01",
                        amount: x.amount.replaceAll(",", ""),
                      })),
                    );
                  } catch (err) {
                    toast.error(String(err));
                  }
                }}
              />
              {!!legacy.length && (
                <>
                  <div className="max-h-80 overflow-auto">
                    {legacy.map((x, i) => (
                      <p key={i}>
                        {String(x.number)} · {String(x.ref)} · {String(x.month)} ·{" "}
                        {String(x.amount)} د.ع
                      </p>
                    ))}
                  </div>
                  <Button
                    disabled={mutation.isPending}
                    onClick={() => run("legacy", { rows: legacy })}
                  >
                    تأكيد تسجيل {legacy.length} تسوية
                  </Button>
                </>
              )}
            </div>
          ) : register ? (
            <>
              <Button
                className="mb-3"
                onClick={() => printPaper(sheet.current!.firstElementChild as HTMLElement, true)}
              >
                طباعة الكشف
              </Button>
              <div ref={sheet} className="overflow-auto">
                <Register rows={register} date={today} />
              </div>
            </>
          ) : draft ? (
            <LetterEditor
              initial={draft}
              busy={mutation.isPending}
              finance={!!data?.finance}
              save={run}
              payroll={payroll}
            />
          ) : detail.error ? (
            <div role="alert">{detail.error.message}</div>
          ) : detail.data ? (
            <Review
              configure={
                data?.admin && !payroll && !employee
                  ? () => {
                      close();
                      choose("settings");
                    }
                  : undefined
              }
              key={id + ":" + detail.data.doc.stage + ":" + detail.data.departments?.join(",")}
              info={detail.data}
              run={run}
              busy={mutation.isPending}
              edit={write}
            />
          ) : (
            <p>جارٍ تحميل الكتاب…</p>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
