import { useState } from "react";
import { readPlans, type parsePlans } from "@/lib/plan-import";

type Plan = ReturnType<typeof parsePlans>[number];
type Props = {
  sites: readonly {id:string; name:string; ctr_code?:string|null}[];
  options: readonly string[];
  existing: (string|null|undefined)[];
  apply: (site:string, plan:Plan, quantities:Map<string,number>) => void;
};

export function PlanImport({sites,options,existing,apply}:Props) {
  const [plans,setPlans] = useState<Plan[]>([]);
  const [index,select] = useState(0);
  const [site,setSite] = useState("");
  const [mapping,map] = useState(new Map<string,string>());
  const [busy,setBusy] = useState(false);
  const [error,fail] = useState("");
  const plan = plans[index];
  const jobs = Array.from(plan?.jobs ?? new Map<string,number>());
  const totals = new Map<string,number>();
  for (const [name,n] of jobs) {
    const target = mapping.get(name) ?? name;
    totals.set(target,(totals.get(target) ?? 0)+n);
  }
  const duplicate = plan && existing.some(note=>note?.includes(`[Excel ${plan.id}]`));
  const invalid = Array.from(totals).some(([name,n])=>!options.includes(name) || n>999999999);
  const style = "block w-full min-w-0 rounded-md border bg-background p-2";
  return <details dir="rtl" className="min-w-0 rounded-xl border bg-card p-4 text-sm">
    <summary className="cursor-pointer font-bold text-primary">استيراد خطط من Excel</summary>
    <div className="mt-3 grid min-w-0 grid-cols-1 gap-3">
      <p>اختر ملفاً بورقتي «خطط الأعمال» و«تفاصيل البنود». راجع كل طلب وأرسله منفرداً. تُضاف الموارد الأخرى إلى الملاحظات دون نقل الموافقات أو تعيين الأفراد.</p>
      <input aria-label="ملف الخطط" type="file" className={style} accept=".xlsx" disabled={busy} onChange={async e=>{
        const file=e.target.files?.[0];
        e.target.value="";
        if (!file) return;
        setBusy(true); fail(""); setPlans([]); select(0); setSite(""); map(new Map());
        try { setPlans(await readPlans(file)); }
        catch (err) { fail(err instanceof Error ? err.message : "تعذر قراءة الملف"); }
        finally { setBusy(false); }
      }}/>
      {busy && <p role="status">جارٍ قراءة الملف…</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {plan && <>
        <label>الخطة من أصل {plans.length}
          <select className={style} value={index} onChange={e=>{select(Number(e.target.value));setSite("");}}>
            {plans.map((p,i)=><option key={p.id} value={i}>{p.id} · {p.location} · {p.project}</option>)}
          </select>
        </label>
        <p>{plan.date} · {plan.count} بند</p>
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 font-sans">{plan.notes}</pre>
        <label>اختر موقع المشروع داخل النظام
          <select className={style} value={site} onChange={e=>setSite(e.target.value)}>
            <option value="">اختر الموقع</option>
            {sites.map(s=><option key={s.id} value={s.id}>{s.name} · {s.ctr_code}</option>)}
          </select>
        </label>
        {jobs.map(([name,n])=><label key={name}>{name} × {n}
          <select className={style} value={mapping.get(name) ?? (options.includes(name)?name:"")}
            onChange={e=>map(new Map(mapping).set(name,e.target.value))}>
            <option value="">حدّد الاختصاص المقابل</option>
            {options.map(o=><option key={o}>{o}</option>)}
          </select>
        </label>)}
        {!jobs.length && <p>لا توجد وظائف في هذه الخطة. أضف اختصاصاً وكمية قبل إرسال الطلب.</p>}
        {duplicate && <p role="alert">رقم الخطة موجود في الطلبات الظاهرة.</p>}
        {invalid && <p>تحقق من مطابقة جميع الاختصاصات والكميات. تُجمع كميات الاختصاص الواحد.</p>}
        <button type="button" className="rounded-md bg-primary p-2 text-primary-foreground disabled:opacity-50"
          disabled={!sites.some(s=>s.id===site)||duplicate||invalid||!plan.count||plan.notes.length>5000}
          onClick={()=>apply(site,plan,totals)}>تعبئة الطلب للمراجعة</button>
        {(!plan.count || plan.notes.length>5000) && <p>راجع البنود وحدّ الملاحظات البالغ 5000 حرف.</p>}
      </>}
    </div>
  </details>;
}
