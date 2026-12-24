import { direction, ui } from "@/lib/ui-language";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Circle, Search } from "lucide-react";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function WorkshopInventorySearch({ date, workshops, busy, isPresent, onSelect, onAssign }: {
  isPresent: (workshop: string, employee: string) => boolean;
  date: string;
  workshops: { id: string; name: string }[];
  busy: boolean;
  onAssign: (workshopId: string, employeeId: string) => Promise<boolean | undefined>;
  onSelect: (workshopId: string, employeeId: string | null) => void;
}) {
  const [input, setInput] = useState("");
  const [page, setPage] = useState(0);
  const [assignment, setAssignment] = useState<{ employee: string; detail: string } | null>(null);
  const [target, setTarget] = useState("");
  const [assigning, setAssigning] = useState(false);
  const reset = () => { setInput(""); setPage(0); setAssignment(null); setTarget(""); };
  const text = input.trim();
  const term = useDebouncedValue(text);
  const ready = term === text && term.length >= 2 && !!date;
  const results = useQuery({
    queryKey: ["workshop-inventory-search", date, term, page],
    enabled: ready,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("search_inventory_workshops", {
        p_date: date, p_term: term, p_offset: page * 20,
      }).abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const rows = results.data ?? [];

  return <section dir={direction()} className="space-y-2 rounded-xl border bg-muted/20 p-3">
    <div className="flex min-h-9 items-center justify-between gap-2">
      <Label htmlFor="inventory-workshop-search">{ui("البحث في جميع الورش")}</Label>
      {input && <Button type="button" variant="ghost" size="sm" disabled={assigning}
        onClick={() => {
          reset();
          document.getElementById("inventory-workshop-search")?.focus({ preventScroll: true });
        }}>{ui("مسح البحث")}</Button>}
    </div>
    <div className="relative">
      <Search aria-hidden className="absolute start-3 top-3 size-4 text-muted-foreground" />
      <Input id="inventory-workshop-search" type="search" maxLength={100} value={input} disabled={assigning}
        className="bg-background ps-9" placeholder={ui("اسم الورشة، الموظف أو رقمه، التخصص، الموقع أو عمل اليوم…")}
        onChange={event => { setInput(event.target.value); setPage(0); setAssignment(null); setTarget(""); }} />
    </div>
    <p className="text-xs leading-5 text-muted-foreground">{ui("اضغط على اسم الموظف لتأشير حضوره في مسودة ورشته. لتثبيت الحضور اضغط «إرسال الجرد».")}</p>
    {text && <div aria-live="polite">
      {text.length < 2 ? <p className="text-sm text-muted-foreground">{ui("اكتب حرفين على الأقل.")}</p>
        : !date ? <p className="text-sm text-muted-foreground">{ui("اختر تاريخ الجرد للبحث.")}</p>
        : !ready || results.isLoading ? <p className="text-sm text-muted-foreground">{ui("جارٍ البحث في الورش…")}</p>
        : results.isError ? <p role="alert" className="text-sm text-destructive">{ui("تعذّر البحث في الورش. ")}<Button size="sm" variant="ghost" onClick={() => results.refetch()}>{ui("إعادة المحاولة")}</Button></p>
        : rows.length === 0 ? <p className="text-sm text-muted-foreground">{ui("لا توجد نتائج مطابقة.")}</p>
        : <ul className="max-h-72 divide-y overflow-auto overscroll-contain rounded-lg border bg-card">
          {rows.slice(0, 20).map(row => {
            const member = !!row.workshop_id && !!row.employee_id;
            const present = member && isPresent(row.workshop_id!, row.employee_id!);
            return <li key={JSON.stringify([row.workshop_id, row.match_kind, row.employee_id])}>
            <button type="button" className={`flex min-h-14 w-full items-center gap-2 px-3 py-2 text-start focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${present ? "cursor-default bg-emerald-500/10" : "hover:bg-muted"}`}
              disabled={busy || assigning}
              aria-disabled={present || busy || assigning}
              onClick={() => {
                if (present) return;
                if (!row.workshop_id) {
                  if (!row.employee_id) return;
                  setAssignment({ employee: row.employee_id, detail: row.detail });
                  setTarget("");
                  return;
                }
                onSelect(row.workshop_id, row.employee_id);
                if (!row.employee_id) reset();
                else { setAssignment(null); setTarget(""); }
              }}>
              <span className="min-w-0 flex-1 break-words"><strong className="block">{member ? row.detail : row.workshop_name || row.detail}</strong>
                <span className="text-sm text-muted-foreground">{member ? row.workshop_name : ui(row.match_kind)}{!member && row.workshop_id && row.match_kind !== "ورشة" && ` · ${row.detail}`}</span>
              </span>
              <span className={`flex w-24 shrink-0 items-center justify-center gap-1 rounded-full py-1.5 text-xs font-medium ${present ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" : "bg-primary/10 text-primary"}`}>
                {member ? present ? <CheckCircle2 aria-hidden className="size-4" /> : <Circle aria-hidden className="size-4" /> : <ArrowLeft aria-hidden className="size-4 rtl:rotate-0 ltr:rotate-180" />}
                {ui(member ? present ? "حاضر" : "تأشير حضور" : row.workshop_id ? "فتح الورشة" : "تنسيب")}
              </span>
            </button>
          </li>;
          })}
        </ul>}
      {ready && (page > 0 || rows.length > 20) && <div className="mt-2 flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>{ui("السابق")}</Button>
        <span className="text-xs">{ui("صفحة ")}{page + 1}</span>
        <Button size="sm" variant="outline" disabled={rows.length <= 20} onClick={() => setPage(page + 1)}>{ui("التالي")}</Button>
      </div>}
    </div>}
    {assignment && <form className="grid gap-3 rounded-lg border bg-card p-3" onSubmit={async (event) => {
      event.preventDefault();
      if (!target || busy || assigning) return;
      setAssigning(true);
      try {
        if (await onAssign(target, assignment.employee)) reset();
      } finally {
        setAssigning(false);
      }
    }}>
      <p className="break-words text-sm font-medium">{assignment.detail}</p>
      <Label htmlFor="inventory-search-workshop">{ui("اختر الورشة المستهدفة")}</Label>
      <select id="inventory-search-workshop" value={target} onChange={(event) => setTarget(event.target.value)}
        disabled={busy || assigning} className="min-h-10 w-full rounded-md border bg-background px-3 text-sm">
        <option value="">{ui("اختر الورشة")}</option>
        {workshops.map((workshop) => <option key={workshop.id} value={workshop.id}>{workshop.name}</option>)}
      </select>
      <Button type="submit" className="justify-self-start" disabled={!target || busy || assigning}>
        {ui(assigning ? "جارٍ الحفظ…" : "تنسيب إلى الورشة")}
      </Button>
    </form>}
  </section>;
}
