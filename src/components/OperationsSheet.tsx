import { createContext, useContext } from "react";
import { useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DocumentPrintPreview } from "@/components/DocumentPrintPreview";
import type { InventoryDetail } from "@/lib/daily-inventory";
import { readWorkspaceName } from "@/lib/workspace-name";
import { ui } from "@/lib/ui-language";
import styles from "./operations-sheet.css?inline";

const SheetRef = createContext<ReactNode>(null);
type Cell = ReactNode;
export function Grid({
  title,
  columns,
  rows,
  widths,
}: {
  title: string;
  columns: string[];
  rows: Cell[][];
  widths?: number[];
}) {
  const ref = useContext(SheetRef);
  return (
    <div className="register">
      <table>
        <colgroup>
          {columns.map((key, i) => (
            <col key={key} style={{ width: widths?.[i] ? widths[i] + "%" : undefined }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th colSpan={columns.length}>
              {ref}{ui(title)} · {rows.length}
            </th>
          </tr>
          <tr>
            {columns.map((key) => (
              <th key={key} scope="col">
                {ui(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((row, i) => (
              <tr key={i}>
                {row.map((value, j) => (
                  <td key={j}>
                    <bdi>{value ?? "—"}</bdi>
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={columns.length}>{ui("لا توجد بنود مسجلة")}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function OperationsPage({
  title,
  date,
  subject,
  code,
  status,
  metrics,
  children,
  signatures,
  compact,
}: {
  title: string;
  date: string;
  subject: string;
  code?: string;
  status: string;
  metrics: [string, Cell][];
  children: ReactNode;
  signatures?: string[];
  compact?: boolean;
}) {
  return (
    <article className={compact ? "ops-paper compact" : "ops-paper"}>
      <style>{styles}</style>
      <div className="folio">
        <div className="letterhead">
          <div>
            <strong>{readWorkspaceName()}</strong>
            <h1>{ui(title)}</h1>
          </div>
          <img src="/icons/icon-192.png" width="56" height="56" alt="" />
          <div>
            <bdi dir="ltr">{date}</bdi>
            <br />
            <bdi>{code}</bdi>
          </div>
        </div>
        <div className="subject">
          <bdi>{subject}</bdi>
          <strong>{ui(status)}</strong>
        </div>
        <div className="strip">
          {metrics.map(([name, n]) => (
            <div key={name}>
              {ui(name)}
              <b>
                <bdi>{n ?? "—"}</bdi>
              </b>
            </div>
          ))}
        </div>
        <SheetRef.Provider value={<div className="sheet-ref"><span>{ui(title)} · <bdi>{subject}</bdi></span><bdi>{code}</bdi><bdi dir="ltr">{date}</bdi></div>}>{children}</SheetRef.Provider>
        {signatures && (
          <div className="endorse">
            {signatures.map((name) => (
              <div key={name}>
                <strong>{ui(name)}</strong>
                <span>{ui("التوقيع")}</span>
                <span>{ui("التاريخ")}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

export function Preview({
  title,
  children,
  count = 1,
}: {
  title: string;
  children: ReactNode;
  count?: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Printer className="size-4" />
        {ui(title)}
      </Button>
      {open && (
        <DocumentPrintPreview title={ui(title)} count={count} onClose={() => setOpen(false)}>
          {children}
        </DocumentPrintPreview>
      )}
    </>
  );
}

type Daily = Pick<InventoryDetail, "items" | "equipment" | "site_name" | "ctr_code" | "day"> & {
  notes?: string | null;
  stage?: string;
  saved: boolean;
};
function total(values: (number | null)[]) {
  return values.length && values.every((v) => v !== null)
    ? values.reduce<number>((s, n) => s + Number(n), 0)
    : null;
}
const money = (v?: number | null) =>
  v == null ? null : v.toLocaleString("en-US", { maximumFractionDigits: 4 });
const delta = (v?: number | null) =>
  v != null && v > 0 ? <strong className="excess">+{v}</strong> : v;

export function DailyPage({
  data,
  review,
}: {
  data: Daily;
  review?: { detail: InventoryDetail; label: string };
}) {
  const { items, equipment } = data;
  const cost = review?.detail;
  return (
    <OperationsPage
      compact={!!cost}
      title={cost ? "كشف الجرد والكلفة اليومية" : "تقرير الموقع اليومي"}
      date={data.day}
      subject={[data.site_name,data.stage].filter(Boolean).join(" · ")}
      code={data.ctr_code}
      status={review?.label ?? (data.saved ? "نسخة محفوظة" : "معاينة الإدخال · قبل الحفظ")}
      metrics={[
        ["الجرد · فرد", total(items.map((x) => x.actual))],
        ["آليات عاملة", total(equipment.map((x) => x.working))],
        ["آليات متوقفة", total(equipment.map((x) => x.idle))],
        cost
          ? ["كلفة الأفراد الحالية · د.ع", money(cost.amount)]
          : ["إجمالي الآليات", total(equipment.map((x) => x.total))],
      ]}
      signatures={cost ? ["إعداد الكشف", "مراجعة التخطيط"] : ["إداري الموقع", "مسؤول الموقع"]}
    >
      <Grid
        title="جرد الكوادر · فرد"
        columns={["التخصص", "موقع", "ورشة", "الكلي", "الملاحظات"]}
        widths={[29, 11, 11, 11, 38]}
        rows={items.map((x) => [
          x.specialty,
          x.on_site,
          x.workshop,
          <b>{x.actual ?? "—"}</b>,
          [
            x.actual != null && x.on_site == null && x.workshop == null
              ? ui("إجمالي غير مفصل")
              : "",
            x.note,
          ]
            .filter(Boolean)
            .join(" · ") || null,
        ])}
      />
      {cost && (
        <>
          <Grid
            title="الطلب والتنفيذ · الفروقات عن CTR بالأفراد"
            columns={["التخصص", "CTR", "الطلب", "النهائي", "الفعلي", "فرق الطلب", "فرق الفعلي"]}
            widths={[28, 10, 10, 10, 10, 16, 16]}
            rows={items.map((x) => [
              x.specialty,
              x.ctr,
              x.requested,
              x.planned,
              x.actual,
              delta(x.request_delta),
              delta(x.actual_delta),
            ])}
          />
          <Grid
            title="تسعير الأفراد الحالي · دينار عراقي"
            columns={["التخصص", "الأجر", "الكلفة", "المراجعة"]}
            rows={items.map((x) => [
              x.specialty,
              money(x.rate),
              money(x.line_cost),
              x.issue
                ? ui(
                    {
                      identity: "هوية غير محسومة",
                      missing_count: "ينقص العدد",
                      missing_split: "ينقص التفصيل",
                      missing_ctr: "ينقص CTR",
                      missing_rate: "ينقص الأجر",
                    }[x.issue],
                  )
                : null,
            ])}
          />
          {cost.request_reason && (
            <p>
              {ui("سبب تجاوز الطلب")} · {cost.request_reason}
            </p>
          )}
          {cost.return_reason && (
            <p>
              {ui("سبب الإعادة")} · {cost.return_reason}
            </p>
          )}
          {cost.planning_notes && (
            <p>
              {ui("ملاحظات التخطيط")} · {cost.planning_notes}
            </p>
          )}
          {!!cost.history?.length && (
            <Grid
              title="سجل القرارات · المبالغ المثبتة وقت الاعتماد"
              columns={["التوقيت · بغداد", "القرار", "المبلغ · د.ع", "السبب"]}
              rows={cost.history.map((h) => [
                new Date(h.at).toLocaleString("en-GB", { timeZone: "Asia/Baghdad" }),
                ui(h.outcome === "approved" ? "معتمد" : "معاد"),
                h.outcome === "approved" ? money(h.amount) : null,
                h.reason,
              ])}
            />
          )}
        </>
      )}
      <Grid
        title="الآليات والمركبات"
        columns={["النوع", "الإجمالي", "عاملة", "متوقفة"]}
        widths={[46, 18, 18, 18]}
        rows={equipment.map((x) => [x.name, x.total, x.working, x.idle])}
      />
      <p>{ui("الشرطة (—) تعني أن القيمة غير متوفرة. الصفر قيمة مسجلة.")}</p>
      {data.notes && (
        <p>
          <b>{ui("ملاحظات الموقع")}</b> · {data.notes}
        </p>
      )}
    </OperationsPage>
  );
}

export function InventoryPrint({
  data,
  cost,
  label,
}: {
  data: InventoryDetail;
  cost: boolean;
  label: string;
}) {
  return (
    <Preview title={cost ? "طباعة الجرد والكلفة" : "طباعة تقرير الموقع"}>
      <DailyPage
        data={{ ...data, notes: data.report.notes, saved: true }}
        review={cost ? { detail: data, label } : undefined}
      />
    </Preview>
  );
}

type Shift = {
  employee_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  effective_from: string;
  grace_minutes: number;
  employees?: { employee_no: string; full_name: string } | null;
};
export function shiftTime(t: string) {
  const [h, m] = t.split(":");
  return (Number(h) % 12 || 12) + ":" + m + " " + ui(Number(h) < 12 ? "ص" : "م");
}
export function ShiftPrint({
  groups,
  days,
}: {
  groups: { key: string; items: Shift[] }[];
  days: string[];
}) {
  if (!groups.length) return null;
  return (
    <Preview
      title={groups.length === 1 ? "طباعة الوردية" : "طباعة كل الورديات"}
      count={groups.length}
    >
      {groups.map(({ key, items }) => (
        <ShiftPage key={key} items={items} days={days} />
      ))}
    </Preview>
  );
}
function ShiftPage({ items, days }: { items: Shift[]; days: string[] }) {
  const first = items[0];
  const people = new Map<string, { name: string; days: Set<number> }>();
  for (const row of items) {
    const person = people.get(row.employee_id) ?? {
      name:
        [row.employees?.full_name, row.employees?.employee_no].filter(Boolean).join(" · ") || "—",
      days: new Set<number>(),
    };
    person.days.add(row.weekday);
    people.set(row.employee_id, person);
  }
  return (
    <OperationsPage
      title="جدول الورديات الأسبوعي"
      date={first.effective_from}
      code={ui("بداية السريان")}
      subject={ui("توزيع الموظفين حسب أيام الأسبوع")}
      status={first.end_time < first.start_time ? "خروج في اليوم التالي" : "وردية مسجلة"}
      metrics={[
        ["بداية الدوام", shiftTime(first.start_time)],
        ["نهاية الدوام", shiftTime(first.end_time)],
        ["السماح · دقيقة", first.grace_minutes],
        ["الموظفون", people.size],
      ]}
      signatures={["إعداد الجدول", "مسؤول القسم", "الموارد البشرية"]}
    >
      <Grid
        title="أيام التكليف"
        columns={["الموظف", ...days]}
        widths={[30]}
        rows={Array.from(people.values(), (p) => [
          p.name,
          ...days.map((_, i) => (p.days.has(i) ? <b>✓</b> : null)),
        ])}
      />
      <p>{ui("✓ يوم مجدول · — لا يوجد تكليف ضمن هذه الوردية")}</p>
    </OperationsPage>
  );
}
