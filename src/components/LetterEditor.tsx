import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Paper } from "./OfficialPaper";
import {
  letters,
  kinds,
  total,
  money,
  type Doc,
  type Person,
  type Attachment,
} from "@/lib/official-letters";
import { Plus, X, ChevronLeft, Send, Paperclip } from "lucide-react";

export const selectClass =
  "h-10 w-full min-w-0 rounded-lg border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-primary";
const readFile = (file: File) =>
  new Promise<Attachment>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({ filename: file.name, mime: file.type, data: String(reader.result).split(",")[1] });
    reader.onerror = () => reject(new Error("تعذر قراءة المرفق"));
    reader.readAsDataURL(file);
  });
export function LetterEditor({
  initial,
  finance,
  save,
  busy,
  payroll,
}: {
  initial: Doc;
  finance: boolean;
  save: (action: string, b: Doc) => void;
  busy: boolean;
  payroll: boolean;
}) {
  const [b, set] = useState<Doc>({ ...initial, files: initial.files ?? [] }),
    [step, go] = useState(0),
    [search, find] = useState(""),
    [uniform, amount] = useState(""),
    [err, error] = useState(""),
    [reading, wait] = useState(false);
  const q = useDebouncedValue(search),
    { user } = useAuth();
  const people = useQuery({
    queryKey: ["letter-people", user?.id, q],
    queryFn: () => letters<Person[]>("people", { q }),
    enabled: step === 1,
  });
  const period = useQuery({
    queryKey: ["letter-period", user?.id, b.due],
    queryFn: () => letters<string>("period", { due: b.due }),
    enabled: !!b.due && b.kind !== "memo" && !b.separate,
  });
  const update = (patch: Partial<Doc>) => set((prev) => ({ ...prev, ...patch }));
  const financial = b.kind !== "memo";
  const fields = (key: "subject" | "title" | "destination" | "issued", label: string) => (
    <label>
      {label}
      <Input
        required
        type={key === "issued" ? "date" : "text"}
        maxLength={160}
        value={b[key]}
        onChange={(e) => update({ [key]: e.target.value })}
      />
    </label>
  );
  const month = (key: "due" | "target", label: string) => (
    <label>
      {label}
      <Input
        required
        type="month"
        value={b[key].slice(0, 7)}
        onChange={(e) => {
          const v = e.target.value ? e.target.value + "-01" : "";
          update(key === "due" ? { due: v, target: v } : { target: v });
        }}
      />
    </label>
  );
  const patch = (index: number, v: Partial<Person>) =>
    update({ items: b.items.map((x, i) => (i === index ? { ...x, ...v } : x)) });
  const valid =
    !!b.items.length &&
    (!financial ||
      b.items.every((x) => /^[0-9]{1,10}$/.test(String(x.amount)) && Number(x.amount) > 0));
  return (
    <form
      className="space-y-5 text-sm [&_label]:grid [&_label]:gap-2 [&_label]:font-medium"
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 2) go(step + 1);
      }}
    >
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
        {["الكتاب", "المستفيدون", "المراجعة"].map((x, i) => (
          <div
            key={x}
            aria-current={step === i ? "step" : undefined}
            className={
              "rounded-lg py-2 text-center text-xs " +
              (step === i ? "bg-card font-bold text-primary shadow-sm" : "text-muted-foreground")
            }
          >
            {i + 1} · {x}
          </div>
        ))}
      </div>
      {step === 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              نوع الكتاب
              <select
                className={selectClass}
                value={b.kind}
                onChange={(e) => update({ kind: e.target.value, separate: false })}
              >
                {Object.entries(kinds)
                  .filter(([k]) => !payroll || k !== "memo")
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </label>
            {fields("issued", "تاريخ الكتاب")}
            {fields("title", "عنوان الكتاب")}
            {fields("destination", "الجهة المعنية")}
          </div>
          {fields("subject", "الموضوع")}
          <label>
            محتوى الكتاب وسبب الاستحقاق
            <Textarea
              required
              rows={4}
              maxLength={4000}
              value={b.body}
              onChange={(e) => update({ body: e.target.value })}
            />
          </label>
          {financial && (
            <section className="space-y-3 rounded-xl border bg-primary/5 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {month("due", "شهر الاستحقاق الأصلي")}
                {!b.separate && month("target", "شهر الصرف")}
              </div>
              {finance && (
                <label className="!flex items-center">
                  <input
                    type="checkbox"
                    checked={b.separate}
                    onChange={(e) => update({ separate: e.target.checked, target: b.due })}
                  />
                  صرف مستقل خارج المسير
                </label>
              )}
              {!b.separate && period.data && period.data !== b.due && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => update({ target: period.data })}
                >
                  اختيار أول شهر مفتوح · {period.data.slice(0, 7)}
                </Button>
              )}
              <p className="text-xs leading-6 text-muted-foreground">
                {b.separate
                  ? "يتطلب تأكيداً مالياً ومرجع صرف مستقل. لا يقسط السلفة مجدداً."
                  : "تضاف القيمة قبل احتساب القسط المستحق. يحسب الصافي النهائي في المسير بعد الاستقطاعات دون قسط إضافي."}
              </p>
            </section>
          )}
          <label>
            ملاحظات
            <Textarea
              rows={2}
              maxLength={600}
              value={b.notes ?? ""}
              onChange={(e) => update({ notes: e.target.value })}
            />
          </label>
          <label className="rounded-xl border border-dashed p-4">
            <span className="flex gap-2">
              <Paperclip size={16} />
              الكتاب الأصلي والمستندات · PDF / JPG / PNG
            </span>
            <Input
              type="file"
              multiple
              disabled={reading}
              accept="application/pdf,image/jpeg,image/png"
              onChange={async (e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = "";
                error("");
                wait(true);
                try {
                  if (
                    list.length + (b.files?.length ?? 0) > 4 ||
                    list.some(
                      (x) =>
                        x.size > 4194304 ||
                        !x.size ||
                        !["application/pdf", "image/png", "image/jpeg"].includes(x.type),
                    )
                  )
                    throw new Error("أربعة ملفات كحد أقصى، ٤ ميغابايت للملف");
                  const files = [...(b.files ?? [])];
                  for (const f of list) files.push(await readFile(f));
                  update({ files });
                } catch (x) {
                  error(String(x));
                } finally {
                  wait(false);
                }
              }}
            />
          </label>
          {b.files?.map((f, i) => (
            <Button
              type="button"
              key={i}
              variant="outline"
              onClick={() => update({ files: b.files?.filter((_, j) => i !== j) })}
            >
              <X />
              {f.filename}
            </Button>
          ))}
        </>
      )}
      {step === 1 && (
        <>
          <Input
            aria-label="بحث الموظفين"
            placeholder="ابحث باسم الموظف أو رقمه"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <div className="max-h-48 divide-y overflow-auto rounded-xl border">
            {people.isLoading
              ? "جارٍ التحميل…"
              : people.error
                ? people.error.message
                : !people.data?.length
                  ? "لا توجد نتائج ضمن صلاحياتك"
                  : people.data.map((x) => (
                      <button
                        type="button"
                        key={x.employee}
                        className="flex w-full items-center justify-between gap-2 p-3 text-start hover:bg-muted disabled:opacity-40"
                        disabled={
                          b.items.some((i) => i.employee === x.employee) || b.items.length >= 500
                        }
                        onClick={() => update({ items: [...b.items, { ...x, amount: uniform }] })}
                      >
                        <span>
                          {x.name} · {x.emp_no}
                          <small className="block text-muted-foreground">
                            {x.department} · {x.position}
                          </small>
                        </span>
                        <Plus size={17} />
                      </button>
                    ))}
          </div>
          {financial && (
            <div className="flex gap-2">
              <Input
                inputMode="numeric"
                placeholder="مبلغ موحد د.ع"
                value={uniform}
                onChange={(e) => amount(e.target.value)}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={!Number(uniform)}
                onClick={() => update({ items: b.items.map((i) => ({ ...i, amount: uniform })) })}
              >
                تطبيق على الجميع
              </Button>
            </div>
          )}
          <div className="divide-y">
            {b.items.map((x, i) => (
              <div
                key={x.employee}
                className="grid grid-cols-[1fr_auto] items-center gap-2 py-3 sm:grid-cols-[1fr_8rem_1fr_auto]"
              >
                <b>{x.name}</b>
                {financial && (
                  <Input
                    aria-label={"مبلغ " + x.name}
                    value={x.amount}
                    required
                    pattern="[0-9]{1,10}"
                    dir="ltr"
                    inputMode="numeric"
                    onChange={(e) => patch(i, { amount: e.target.value })}
                  />
                )}
                <Input
                  placeholder="ملاحظة"
                  maxLength={160}
                  value={x.note ?? ""}
                  onChange={(e) => patch(i, { note: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={"إزالة " + x.name}
                  onClick={() =>
                    update({ items: b.items.filter((t) => t.employee !== x.employee) })
                  }
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
          <div className="rounded-xl bg-muted p-4 font-bold">
            {b.items.length} مستفيد {financial && valid && " · " + money(total(b)) + " د.ع"}
          </div>
        </>
      )}
      {step === 2 && (
        <Paper doc={{ ...b, stage: "draft", version: (b.version ?? 0) + 1, events: [] }} />
      )}
      {err && (
        <p role="alert" className="text-destructive">
          {err}
        </p>
      )}
      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-background py-3">
        {step > 0 && (
          <Button type="button" variant="outline" onClick={() => go(step - 1)}>
            السابق
          </Button>
        )}
        {step < 2 ? (
          <Button
            disabled={
              reading ||
              (step === 1 && !valid) ||
              (step === 0 &&
                (!b.body.trim() ||
                  !b.subject.trim() ||
                  !b.title.trim() ||
                  !b.destination.trim() ||
                  b.target < b.due))
            }
          >
            {step === 0 ? "اختيار المستفيدين" : "معاينة الكتاب"}
            <ChevronLeft />
          </Button>
        ) : (
          <>
            <Button
              type="button"
              disabled={busy}
              variant="outline"
              onClick={() => save("draft", b)}
            >
              حفظ مسودة
            </Button>
            <Button type="button" disabled={busy} onClick={() => save("submit", b)}>
              <Send />
              إرسال للاعتماد
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
