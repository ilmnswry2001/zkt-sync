import { useState, useEffect } from "react";
import { readWorkspaceName } from "@/lib/workspace-name";
import { Button } from "@/components/ui/button";
import { DocumentPrintPreview } from "./DocumentPrintPreview";

type Entry = {
  id: string;
  employee: string;
  date: string;
  kind: string;
  notes: string | null;
  amount?: number | null;
  state: string;
  english?: [string, string];
};

export function usePageSelection<T extends { id: string }>(rows: T[], scope: string) {
  const [pick, set] = useState({ scope, ids: new Set<string>() });
  useEffect(() => { set({ scope, ids: new Set<string>() }); }, [scope]);
  const ids = pick.scope === scope ? pick.ids : new Set<string>();
  const chosen = rows.filter(row => ids.has(row.id));
  function toggle(id: string) {
    const next = new Set(chosen.map(row => row.id));
    if (!next.delete(id)) next.add(id);
    set({ scope, ids: next });
  }
  const all = rows.length > 0 && chosen.length === rows.length;
  return {
    chosen, toggle, ids,
    control: <input type="checkbox" aria-label="تحديد الصفحة" disabled={!rows.length}
      checked={all} ref={e => { if (e) e.indeterminate = !all && chosen.length > 0; }}
      onChange={() => set({ scope, ids: new Set(all ? [] : rows.map(row => row.id)) })} />,
  };
}

export function HrPrint({ records, penalty = false }: { records: Entry[]; penalty?: boolean }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("ar");
  const title = penalty ? "استمارة عقوبة أو تغيّب" : "كشف إضافة على الراتب";
  const workspace = readWorkspaceName();
  const both = penalty && mode === "both";
  return <>
    <Button variant="outline" disabled={!records.length} onClick={() => setOpen(true)}>
      معاينة وطباعة المحدد ({records.length})
    </Button>
    {open && records.length > 0 && <DocumentPrintPreview title={title} count={records.length * (both ? 2 : 1)}
      onClose={() => setOpen(false)}
      options={penalty && <div className="flex flex-wrap gap-2">
        {[[ "ar", "عربي" ], [ "both", "عربي وإنجليزي" ], [ "letter", "كتاب صادر" ]].map(([key, label]) =>
          <Button key={key} size="sm" aria-pressed={mode === key} variant={mode === key ? "default" : "outline"}
            onClick={() => setMode(key)}>{label}</Button>)}
      </div>}>
      {records.map(row => (both ? [false, true] : [false]).map(en => {
        const letter = mode === "letter";
        const fields = [
          [en ? "Employee" : "الموظف", row.employee],
          [en ? "Type" : "النوع", en ? row.english?.[0] : row.kind],
          [en ? "Date" : penalty ? "التاريخ" : "شهر الإضافة", row.date],
          [en ? "Record status" : "حالة السجل", en ? row.english?.[1] : row.state],
          ...(row.amount === undefined ? [] : [[en ? "Amount (IQD)" : "المبلغ (د.ع)", row.amount?.toLocaleString("en-US")]]),
          [en ? "Details" : "التفاصيل", row.notes],
        ];
        const signatures = letter ? ["توقيع المخوّل والختم"] : en
          ? ["Employee", "Department head", "Project administration", "HR"]
          : ["الموظف", "رئيس القسم", "إدارة المشروع", "الموارد البشرية"];
        return <article key={row.id + String(en)} className="hr" dir={en ? "ltr" : "rtl"} lang={en ? "en" : "ar"}>
          <header><div><strong>{workspace}</strong>
            <h1>{en ? "Penalty / absence record" : letter ? "كتاب صادر · " + row.kind : title}</h1></div>
            <bdi>{row.date}</bdi></header>
          {letter && <p>العدد ____________　 التاريخ ____________　 إلى __________________</p>}
          <table><tbody>{fields.map(([key, value]) => <tr key={key}>
            <th scope="row">{key}</th><td><bdi>{value || "—"}</bdi></td>
          </tr>)}</tbody></table>
          <small>{en ? "Record ID" : "مرجع السجل"} · <bdi>{row.id}</bdi></small>
          <div className="sign">{signatures.map(s => <div key={s}>{s}</div>)}</div>
        </article>;
      }))}
    </DocumentPrintPreview>}
  </>;
}
