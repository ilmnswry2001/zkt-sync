import { direction, ui } from "./ui-language";
import { escapeHtml } from "./report-print";
import { normalizePersonName, normalizeStaffAssignments } from "./planning-staff";

type ReportSpecialty = { specialty: string; quantity: number; notes?: string; heavy_equipment?: boolean; equipment_name?: string; equipment_quantity?: number };
type ReportPlan = {
  id: string; site_name: string; request_date: string; requested_by_name: string; applicant_name: string;
  status: string; specialties: ReportSpecialty[]; assigned_staff: unknown;
  final_plan: { title?: string; notes?: string; specialties?: ReportSpecialty[] } | null;
  request_notes?: string | null; engineer_notes?: string | null; management_notes?: string | null; planning_notes?: string | null;
};

function metric(label: string, value: unknown) {
  return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function signatures(labels: string[]) {
  return `<div class="ops-signatures">${labels.map((label) => `<div><span>${escapeHtml(label)}</span><i></i></div>`).join("")}</div>`;
}

const planPrintText = (label: string) => escapeHtml(ui(label));
const bidi = (value: unknown) => `<bdi>${escapeHtml(value)}</bdi>`;

function planQuantity(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : null;
}

export function finalPlanReportMarkup(plan: ReportPlan, site?: { ctr_code?: string | null; location?: string | null }) {
  const issued = plan.status === "finalized";
  const original = new Map((plan.specialties ?? []).map(item => [normalizePersonName(item.specialty), item]));
  const approved = new Map((issued ? plan.final_plan?.specialties ?? [] : []).map(item => [normalizePersonName(item.specialty), item]));
  const assigned = new Map(normalizeStaffAssignments(plan.assigned_staff).map(group => [group.specialty, group]));
  const specialties = [...new Set([...original.keys(), ...approved.keys(), ...assigned.keys()])].filter(Boolean);
  const rows = specialties.map(specialty => {
    const group = assigned.get(specialty);
    const employees = group?.employees.filter(employee => Boolean(employee.full_name)) ?? [];
    const employeeNames = new Set(employees.map(employee => employee.full_name.toLocaleLowerCase("ar")));
    const legacyNames = group?.names.filter(name => !employeeNames.has(name.toLocaleLowerCase("ar"))) ?? [];
    const people = [...employees.map(employee => ({ name: employee.full_name, number: employee.employee_no })),
      ...legacyNames.map(name => ({ name, number: "" }))]
      .sort((a, b) => a.name.localeCompare(b.name, "ar") || a.number.localeCompare(b.number));
    return {
      specialty, people,
      original: planQuantity(original.get(specialty)?.quantity),
      approved: planQuantity(approved.get(specialty)?.quantity),
    };
  });
  const showBoth = issued && rows.some(row => row.original !== row.approved);
  const quantity = (value: number | null) => value === null ? planPrintText("غير مدخل") : bidi(value);
  const coverageRows = rows.map(row => {
    const target = issued ? row.approved : row.original;
    const count = row.people.length;
    const remaining = target === null ? null : Math.max(0, target - count);
    const label = target === null ? (issued ? "العدد المعتمد غير مدخل" : "لم يُطلب هذا التخصص")
      : target === 0 && count === 0 ? "غير مطلوب"
      : count === 0 ? "لم يُوزّع بعد"
      : count < target ? "توزيع ناقص"
      : count > target ? "أكثر من المطلوب" : "مكتمل";
    const tone = target === null || (target === 0 && count === 0) ? "neutral"
      : count < target ? "warning" : count > target ? "over" : "complete";
    return { ...row, target, count, remaining, label, tone };
  });
  const definedCoverage = coverageRows.filter(row => row.target !== null);
  const partial = definedCoverage.length !== coverageRows.length;
  const targetTotal = definedCoverage.length ? definedCoverage.reduce((sum, row) => sum + (row.target ?? 0), 0) : null;
  const remainingTotal = definedCoverage.length ? definedCoverage.reduce((sum, row) => sum + (row.remaining ?? 0), 0) : null;
  const assignedTotal = coverageRows.reduce((sum, row) => sum + row.count, 0);
  const coverage = coverageRows.map(row => {
    return `<tr><th scope="row">${bidi(row.specialty)}</th>
      ${showBoth ? `<td>${quantity(row.original)}</td>` : ""}
      <td>${quantity(row.target)}</td><td>${bidi(row.count)}</td><td>${row.remaining === null ? "—" : bidi(row.remaining)}</td>
      <td><span class="ops-plan-badge ops-plan-badge-${row.tone}">${planPrintText(row.label)}</span></td></tr>`;
  }).join("");
  const roster = rows.flatMap(row => row.people.map((person, index) =>
    `<tr${index === 0 ? ' class="ops-plan-group-start"' : ""}><td>${bidi(row.specialty)}</td><th scope="row">${bidi(person.name)}</th><td>${person.number ? bidi(person.number) : "—"}</td></tr>`,
  )).join("");
  const labels = ["التخصص", ...(showBoth ? ["الطلب الأصلي"] : []), issued ? "المعتمد" : "المطلوب", "المكلّف", "المتبقي", "الحالة"];
  const scope = issued ? approved : original;
  const equipmentUsesOriginal = issued && !Array.isArray(plan.final_plan?.specialties);
  const equipment = [...(equipmentUsesOriginal ? original : scope).values()].filter(item => item.heavy_equipment);
  const notes = [
    ["ملاحظات الطلب", plan.request_notes], ["ملاحظات التخطيط", plan.planning_notes],
    ["ملاحظات التوزيع", plan.management_notes], ["ملاحظات المهندس", plan.engineer_notes],
    ["ملاحظات الإصدار", plan.final_plan?.notes],
    ...[...scope.values()].map(item => [item.specialty, item.notes]),
  ].filter(([, note], index, entries) => note?.trim() && note.trim() !== "-" &&
    entries.findIndex(([, earlier]) => earlier?.trim() === note.trim()) === index);
  const status = issued ? "خطة صادرة"
    : plan.status === "requested" ? "لم تصدر · بانتظار موافقة التخطيط"
    : plan.status === "planning_approved" ? "لم تصدر · قيد توزيع الكوادر"
    : plan.status === "management_review" ? "لم تصدر · بانتظار الإصدار" : "الخطة لم تصدر";
  const detail = (label: string, value: string) => `<div><dt>${planPrintText(label)}</dt><dd>${value}</dd></div>`;
  const title = plan.final_plan?.title?.trim();
  const summary = (style: string, label: string, value: number | null) =>
    `<div class="ops-plan-metric ops-plan-metric-${style}"><dt>${planPrintText(label)}</dt><dd>${value === null ? "—" : bidi(value)}</dd></div>`;
  return `<section class="ops-report ops-sheet ops-plan" dir="${direction()}">
    <header class="ops-plan-header">
      <div><p class="ops-plan-brand"><bdi dir="ltr">EMAD_tc</bdi> · ${planPrintText("إدارة المشاريع")}</p>
      <h2>${planPrintText("خطة عمل الموقع")}</h2>
      <p class="ops-plan-project">${bidi(title || plan.site_name)}</p>
      ${title && title !== plan.site_name ? `<p>${bidi(plan.site_name)}</p>` : ""}
      ${site?.location ? `<p>${bidi(site.location)}</p>` : ""}</div>
      <aside class="ops-plan-context">
        <strong class="ops-plan-status">${planPrintText(status)}</strong>
        <dl class="ops-plan-details">
          ${detail("كود الموقع / CTR", site?.ctr_code ? bidi(site.ctr_code) : planPrintText("غير مدخل"))}
          ${detail("تاريخ التشغيل", `<time dir="ltr" datetime="${escapeHtml(plan.request_date)}">${escapeHtml(plan.request_date)}</time>`)}
          ${detail("طالب الخطة", bidi(plan.applicant_name || plan.requested_by_name || "—"))}
        </dl>
      </aside>
    </header>
    <dl class="ops-plan-summary">
      ${summary("target", issued ? (partial ? "المعتمد المسجّل" : "إجمالي المعتمد") : (partial ? "المطلوب المسجّل" : "إجمالي المطلوب"), targetTotal)}
      ${summary("assigned", "المكلّفون", assignedTotal)}
      ${summary("remaining", partial ? "المتبقي للتخصصات ذات العدد المدخل" : "المتبقي", remainingTotal)}
    </dl>
    <h3>${planPrintText("الكوادر المطلوبة")}</h3>
    <table class="ops-plan-table ops-plan-coverage">
      <colgroup><col class="ops-plan-trade">${labels.slice(1, -1).map(() => "<col>").join("")}<col class="ops-plan-state"></colgroup>
      <thead><tr>${labels.map(label => `<th scope="col">${planPrintText(label)}</th>`).join("")}</tr></thead>
      <tbody>${coverage || `<tr><td colspan="${labels.length}">${planPrintText("لا توجد تخصصات مطلوبة في هذه الخطة.")}</td></tr>`}</tbody>
    </table>
    <h3 class="ops-plan-roster-heading">${planPrintText("من المكلّف؟")}</h3>
    ${!issued && roster ? `<p class="ops-plan-hint">${planPrintText("هذه الأسماء محفوظة في توزيع الخطة الحالية، والخطة لم تصدر بعد.")}</p>` : ""}
    ${roster ? `<table class="ops-plan-table ops-plan-people">
      <colgroup><col class="ops-plan-person-trade"><col><col class="ops-plan-person-number"></colgroup>
      <thead><tr><th scope="col">${planPrintText("التخصص")}</th><th scope="col">${planPrintText("اسم المكلّف")}</th><th scope="col">${planPrintText("الرقم الوظيفي")}</th></tr></thead>
      <tbody>${roster}</tbody>
    </table>` : `<p class="ops-plan-empty">${planPrintText("لم يُكلّف أي شخص في هذه الخطة بعد.")}</p>`}
    ${equipment.length ? `<h3>${planPrintText(equipmentUsesOriginal ? "الآليات المطلوبة أصلاً" : "الآليات")}</h3><table class="ops-plan-table"><thead><tr>
      <th scope="col">${planPrintText("التخصص")}</th><th scope="col">${planPrintText("الآلية")}</th><th scope="col">${planPrintText("العدد")}</th>
      </tr></thead><tbody>${equipment.map(item => `<tr><th scope="row">${bidi(item.specialty)}</th><td>${bidi(item.equipment_name || ui("غير محددة"))}</td><td>${quantity(planQuantity(item.equipment_quantity))}</td></tr>`).join("")}</tbody></table>` : ""}
    ${notes.length ? `<h3>${planPrintText("الملاحظات")}</h3>${notes.map(([label, note]) => `<div class="ops-plan-note"><strong>${bidi(label)}</strong><p dir="auto">${escapeHtml(note)}</p></div>`).join("")}` : ""}
    ${issued ? signatures(["طالب الخطة", "قسم التخطيط", "مسؤول توزيع الكوادر"].map(label => String(ui(label)))) : ""}
  </section>`;
}

type WorkshopLine = { attended: boolean; role_label: string | null; employee_no_snapshot: string; employee_name_snapshot: string };
export function workshopSummaryMarkup(date: string, lines: Pick<WorkshopLine, "attended" | "role_label">[]) {
  const specialties = new Map<string, number>();
  let present = 0;
  for (const line of lines) {
    if (!line.attended) continue;
    const label = line.role_label?.trim() ?? "";
    specialties.set(label, (specialties.get(label) ?? 0) + 1);
    present++;
  }

  const ranked = [...specialties].sort(([labelA, a], [labelB, b]) => b - a || labelA.localeCompare(labelB, "ar"));
  const largest = ranked[0]?.[1] ?? 1;
  const rows = ranked.map(([label, count]) => `<tr>
    <th scope="row">${escapeHtml(label || ui("بدون تخصص"))}</th>
    <td aria-hidden="true" class="ops-summary-chart"><span style="width:${count / largest * 100}%"></span></td>
    <td class="ops-summary-count">${count}</td>
  </tr>`).join("");

  return `<section class="ops-report ops-sheet ops-workshop-summary">
    <header class="ops-summary-header">
      <div><h2>${ui("ملخص الحاضرين")}</h2><time dir="ltr" datetime="${escapeHtml(date)}">${escapeHtml(date)}</time></div>
      <div class="ops-summary-total"><strong>${present}</strong><span>${ui("إجمالي الحاضرين")}</span></div>
    </header>
    <h3>${ui("الحاضرون حسب التخصص")}</h3>
    <table class="ops-summary-table"><thead><tr><th scope="col">${ui("التخصص / الصفة")}</th>
      <th aria-hidden="true"></th><th scope="col" class="ops-summary-count">${ui("العدد")}</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="3">${ui("لم يتم تسجيل حضور أي موظف.")}</td></tr>`}</tbody></table>
  </section>`;
}

export function workshopReportMarkup({ name, date, notes, lines }: { name: string; date: string; notes?: string | null; lines: (WorkshopLine & { checkIn?: { deviceName: string; time: string } | null })[] }) {
  const present = lines.filter((line) => line.attended);
  const rows = present.map((line, index) => `<tr><td class="ops-num">${index + 1}</td><td class="ops-name">${escapeHtml(line.employee_name_snapshot)}</td><td class="ops-num">${escapeHtml(line.employee_no_snapshot)}</td><td>${escapeHtml(line.role_label || "—")}</td><td>${escapeHtml(line.checkIn?.deviceName ?? ui("لا توجد بصمة دخول"))}</td><td class="ops-num"><bdi>${escapeHtml(line.checkIn?.time ?? "—")}</bdi></td></tr>`).join("");
  return `<section class="ops-report ops-sheet"><header class="ops-header"><div><span class="ops-kicker">${ui("EMAD_tc / الجرد اليومي للورش")}</span><h2>${escapeHtml(name)}</h2><p>${ui("سجل حضور الكادر")}</p></div><div class="ops-document"><b>${ui("تقرير الورشة اليومي")}</b><span>${escapeHtml(date)}</span></div></header><div class="ops-metrics">${metric("إجمالي الكادر", lines.length)}${metric("الحاضرون", present.length)}${metric("الغائبون", lines.length - present.length)}${metric("نسبة الحضور", `${lines.length ? Math.round(present.length / lines.length * 100) : 0}%`)}</div><div class="ops-section-label"><h3>${ui("كشف الحاضرين")}</h3><span>${present.length} موظف</span></div><table class="ops-roster"><thead><tr><th class="ops-num">#</th><th>${ui("اسم الموظف")}</th><th class="ops-num">${ui("الرقم الوظيفي")}</th><th>${ui("التخصص / الصفة")}</th><th>${ui("جهاز الدخول")}</th><th class="ops-num">${ui("وقت الدخول")}</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="ops-empty">لا يوجد حضور مسجل</td></tr>'}</tbody></table>${notes ? `<div class="ops-note"><b>${ui("ملاحظات الورشة")}</b><p>${escapeHtml(notes)}</p></div>` : ""}${signatures(["مسؤول الورشة", "إعداد الجرد", "التدقيق / الاعتماد"])}<footer class="ops-footer"><span>${ui("EMAD_tc · الجرد اليومي")}</span><span>${escapeHtml(name)} / ${escapeHtml(date)}</span></footer></section>`;
}
