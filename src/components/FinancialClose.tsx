import type { FinancialSnapshot } from "@/lib/project-financials";
import {Grid,OperationsPage,Preview} from "./OperationsSheet";
const iqd=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
export function FinancialClose({snapshot:s,project,from,end}:{snapshot:FinancialSnapshot;project:{name:string;ctr_code:string};from:string|null;end:string}){
 const period=(from??"البداية")+" — "+end;
 const status=s.pendingTotal||s.changed||s.unverified||s.materials.cumulative_unpriced?"يحتاج مراجعة":"كشف داخلي";
 const rows=s.days.map(d=>[d.day,"#"+d.id,d.verified?"مطابقة أفراد":"اعتماد سابق",d.changed?"تغيّر المصدر":"محفوظ",iqd(d.amount)]);
 const waiting=s.pending.map(d=>[d.day,d.biometric?"اعتماد بصمة فقط":"تقرير موقع","خارج الإجمالي"]);
 const total=s.fixedLabor+s.materials.period_cost;
 return <section dir="rtl" className="overflow-hidden rounded-2xl border bg-card">
 <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-primary/5 px-4 py-3">
 <div><h3 className="font-bold">تسوية الكلفة · <bdi>{project.ctr_code}</bdi></h3><p className="mt-1 text-xs text-muted-foreground"><bdi>{period}</bdi> · آخر قرار اعتماد لكل يوم</p></div>
 <Preview title="طباعة كشف التسوية">
 <OperationsPage compact title="كشف تسوية كلفة المشروع" date={period} subject={project.name} code={project.ctr_code} status={status} metrics={[["أيام معتمدة",s.days.length],["خارج الإجمالي",s.pending.length],["حركات بلا سعر",s.materials.period_unpriced]]}>
 <div className="close-band"><span>إجمالي البنود المثبتة والمسعّرة · د.ع</span><strong dir="ltr">{iqd(total)}</strong></div>
 <Grid title="ملخص الفترة · دينار عراقي" columns={["البيان","مرجع الاحتساب","القيمة"]} rows={[
 ["كلفة الأفراد",s.days.length+" يوم معتمد",s.days.length?iqd(s.fixedLabor):"لا اعتماد"],
 ["المواد المسعرة","صافي حركات الصرف",iqd(s.materials.period_cost)],
 ["إجمالي الفترة","الأفراد والمواد المسعّرة",iqd(total)]]}/>
 {!!rows.length&&<Grid title="قرارات التخطيط · د.ع" columns={["اليوم","القرار","مطابقة الأفراد","التقرير","المبلغ"]} rows={rows}/>}
 {!!s.crew.length&&<Grid title="تفصيل أجور الفترة · د.ع" columns={["التخصص","أيام الأفراد","أجر اليوم المثبت","الكلفة"]} rows={s.crew.map(c=>[c.name,c.period_count,iqd(c.rate),iqd(c.cost)])}/>}
 {!!waiting.length&&<Grid title="للمراجعة · لا تدخل المبالغ" columns={["اليوم","المصدر","المعالجة"]} rows={waiting}/>}
 <div className="close-sign"><p className="fleet-notes">حتى تاريخ النهاية · تقارير بلا اعتماد {s.pendingTotal} · اعتمادات بلا كشف أسماء {s.unverified} · تقارير تغيّرت {s.changed} · حركات غير مسعّرة {s.materials.cumulative_unpriced}. لا يمثل هذا الكشف أمر صرف.</p>
 <div className="close-ref"><bdi>{project.ctr_code} · {project.name}</bdi><bdi>{period} · {iqd(total)} د.ع</bdi></div>
 <div className="endorse">{["إعداد الكشف","تدقيق التخطيط","المراجعة المالية"].map(role=><div key={role}><strong>{role}</strong><span>التوقيع</span><span>التاريخ</span></div>)}</div></div>
 </OperationsPage></Preview></div>
 <div className="grid gap-3 p-4 md:grid-cols-2">
 {[[ "قرارات الفترة",rows],["خارج الإجمالي",waiting]].map(([label,entries],i)=>{
 const list=entries as string[][];
 return <details key={i} className="min-w-0 rounded-xl border p-3" open={i===1&&list.length>0}>
 <summary className="cursor-pointer font-semibold">{String(label)} <span className="mx-2 rounded-full border bg-muted px-2 tabular-nums">{list.length}</span></summary>
 <div className="mt-2 max-h-60 overflow-y-auto text-sm">{list.length?list.map(r=><div key={r[0]} className="flex flex-wrap items-center justify-between gap-2 border-t py-2"><bdi className="tabular-nums">{r[0]}</bdi><span>{r.slice(1,-1).join(" · ")}</span><strong className={i?"text-amber-800 dark:text-amber-300":"text-primary"}>{r.at(-1)}{i?"":" د.ع"}</strong></div>):"لا توجد سجلات للفترة"}</div>
 </details>})}</div>
 {status==="يحتاج مراجعة"&&<p className="border-t border-amber-500/30 bg-amber-500/10 p-3 text-sm">حتى تاريخ النهاية · {s.pendingTotal} بلا اعتماد · {s.unverified} اعتماد سابق دون مطابقة أسماء · {s.changed} تغيّر بعد الاعتماد · {s.materials.cumulative_unpriced} حركة بلا سعر. يبقى آخر مبلغ مثبت حتى اعتماد بديل.</p>}
 </section>
}