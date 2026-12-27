import { useState } from "react";
import { Printer } from "lucide-react";
import { OperationsPage } from "./OperationsSheet";
import { DocumentPrintPreview } from "./DocumentPrintPreview";
import { Button } from "./ui/button";
import { ui } from "@/lib/ui-language";

export type Movement = {
  id: string;
  verify_time: string;
  processing_status: string;
  user_pin: string | null;
  device_id: string | null;
  device: { name: string } | null;
  upload: { file_name: string } | null;
  employee_id: string | null;
  employee: { full_name: string } | null;
  employee_no: string | null;
  error_message: string | null;
};
const labels: Record<string, string> = {
  inserted: "مسجلة",
  duplicate: "مكررة",
  unmatched: "رقم غير معرف",
  pending: "قيد المعالجة",
  error: "خطأ",
};
export const statusLabel = (s: string) => labels[s] ?? s;
const clock = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Baghdad",
});
export const movementTime = (time: string) => clock.format(new Date(time));

function counts(rows: Movement[]): [string, number][] {
  const count = (state: string) => rows.filter((r) => r.processing_status === state).length;
  return [
    ["الحركات", rows.length],
    ["مسجلة", count("inserted")],
    ["مكررة", count("duplicate")],
    ["تحتاج متابعة", count("error") + count("pending") + count("unmatched")],
  ];
}

export function VerificationRegister({
  rows,
  page,
  devices,
}: {
  rows: Movement[];
  page: number;
  devices: { id: string; name: string }[];
}) {
  const [copy, setCopy] = useState<{ items: Movement[]; page: number; printed: string } | null>(
    null,
  );
  if (!rows.length && !copy) return null;
  const title = ui("كشف التحقق من حركات البصمة");
  return (
    <section className="rounded-xl border bg-muted/20 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">
            {ui("حركات الصفحة الحالية")} · {page}
          </h3>
          <p className="text-xs text-muted-foreground">
            {ui("التوقيت حسب بغداد. الأعداد للحركات وليست لأيام الدوام أو عدد الموظفين.")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!rows.length}
          onClick={() =>
            setCopy({ items: rows, page, printed: movementTime(new Date().toISOString()) })
          }
        >
          <Printer className="size-4" />
          {ui("معاينة وطباعة الصفحة")}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {counts(rows).map(([label, n], i) => (
          <div key={label} className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">{ui(label)}</div>
            <b
              className={
                [
                  "text-xl",
                  "text-xl text-primary",
                  "text-xl text-amber-700 dark:text-amber-300",
                  "text-xl text-rose-700 dark:text-rose-300",
                ][i]
              }
            >
              {n}
            </b>
          </div>
        ))}
      </div>
      {copy && (
        <DocumentPrintPreview title={title} count={1} onClose={() => setCopy(null)}>
          <OperationsPage
            title="كشف التحقق من حركات البصمة"
            date={copy.printed}
            code={ui("وقت الطباعة · بغداد")}
            status={ui("للتدقيق")}
            subject={ui("صفحة النتائج") + " " + copy.page}
            metrics={counts(copy.items)}
            compact
            signatures={["إعداد الكشف", "تدقيق الموارد البشرية"]}
          >
            <p>
              {ui("الحركات المكررة لا تضيف حضوراً جديداً. الأعداد تخص صفحة النتائج المحددة فقط.")}
            </p>
            <div className="register">
              <table>
                <colgroup>
                  {[6, 17, 21, 17, 20, 19].map((v, i) => (
                    <col key={i} style={{ width: v + "%" }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th colSpan={6}>{ui("تفاصيل الحركات · توقيت بغداد")}</th>
                  </tr>
                  <tr>
                    {[
                      "ت",
                      "وقت الحركة",
                      "الجهاز / الملف",
                      "معرّف البصمة",
                      "الموظف المطابق",
                      "المعالجة",
                    ].map((k) => (
                      <th key={k} scope="col">
                        {ui(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {copy.items.map((r, i) => (
                    <tr key={r.id}>
                      <td>{i + 1}</td>
                      <td dir="ltr">{movementTime(r.verify_time).split(" ").join("\n")}</td>
                      <td>
                        <bdi>
                          {r.device?.name ?? devices.find((d) => d.id === r.device_id)?.name ?? "—"}
                        </bdi>
                        <div dir="auto">{r.upload?.file_name}</div>
                      </td>
                      <td>
                        <bdi>{r.user_pin || "—"}</bdi>
                      </td>
                      <td>
                        {r.employee_id
                          ? (r.employee?.full_name ?? ui("موظف مرتبط"))
                          : ui("غير مرتبط")}
                        <div dir="ltr">{r.employee_no}</div>
                      </td>
                      <td>
                        <b>{ui(statusLabel(r.processing_status))}</b>
                        <div>{r.error_message}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </OperationsPage>
        </DocumentPrintPreview>
      )}
    </section>
  );
}
