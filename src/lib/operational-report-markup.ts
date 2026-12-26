import { direction, ui } from "./ui-language";
import { escapeHtml } from "./report-print";
import { resolvePlanPresentation } from "./plan-presentation";
import { normalizePersonName, normalizeStaffAssignments } from "./planning-staff";

type ReportSpecialty = {
  specialty: string;
  quantity: number;
  notes?: string;
  heavy_equipment?: boolean;
  equipment_name?: string;
  equipment_quantity?: number;
};
type ReportPlan = {
  id: string;
  site_name: string;
  request_date: string;
  requested_by_name: string;
  applicant_name: string;
  status: string;
  specialties: ReportSpecialty[];
  assigned_staff: unknown;
  final_plan: { title?: string; notes?: string; specialties?: ReportSpecialty[] } | null;
  request_notes?: string | null;
  engineer_notes?: string | null;
  management_notes?: string | null;
  planning_notes?: string | null;
};

function metric(label: string, value: unknown) {
  return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function signatures(labels: string[]) {
  return `<div class="ops-signatures">${labels.map((label) => `<div><span>${escapeHtml(label)}</span><i></i></div>`).join("")}</div>`;
}

const planPrintText = (label: string) => escapeHtml(ui(label));
const bidi = (value: unknown) => `<bdi>${escapeHtml(value)}</bdi>`;

export function finalPlanReportMarkup(
  plan: ReportPlan,
  site?: { ctr_code?: string | null; location?: string | null },
) {
  const { meta, cleanRequestNotes, cleanFinalNotes, issued, jobRows, vehicleRows, equipmentRows } =
    resolvePlanPresentation(plan);

  const title = meta?.projectDescription || plan.final_plan?.title?.trim() || plan.site_name;
  const siteBadge = site?.ctr_code || plan.site_name;
  const status = issued
    ? "خطة صادرة"
    : plan.status === "requested"
      ? "بانتظار موافقة التخطيط"
      : plan.status === "planning_approved"
        ? "قيد توزيع الكوادر"
        : plan.status === "management_review"
          ? "بانتظار الإصدار النهائي"
          : "الخطة لم تصدر";

  const requiredTotal = jobRows.reduce((sum, r) => sum + r.required, 0);
  const assignedTotal = jobRows.reduce((sum, r) => sum + r.assignedCount, 0);
  const activitiesText = meta?.activities || "—";
  const dailyNotesText =
    meta?.dailyNotes || plan.engineer_notes?.trim() || cleanFinalNotes || cleanRequestNotes || "—";

  const stepIndex =
    plan.status === "finalized"
      ? 3
      : plan.status === "management_review"
        ? 2
        : plan.status === "planning_approved"
          ? 1
          : 0;

  const stepsMarkup = [
    ["1", "إرسال الخطة", meta?.creatorName || plan.applicant_name || plan.requested_by_name || "—", "step-blue"],
    ["2", "موافقة التخطيط", "قسم التخطيط", "step-green"],
    ["3", "توزيع الكوادر", "الأقسام الساندة", "step-teal"],
    ["4", "الإصدار النهائي", issued ? "معتمدة" : "قيد المتابعة", "step-amber"],
  ]
    .map(([num, label, actor, cls], idx) => {
      const active = idx <= stepIndex;
      return `<div class="exec-step ${active ? cls : "step-muted"}">
        <div class="exec-step-head"><span>${num}</span><strong>${planPrintText(label)}</strong></div>
        <small>${bidi(actor)}</small>
      </div>`;
    })
    .join("");

  const jobsMarkup = jobRows
    .map((row) => {
      const chips = row.displayChips.length
        ? row.displayChips.map((c) => `<span class="exec-chip">${bidi(c)}</span>`).join("")
        : "—";
      const badgeCls = row.isApproved ? "exec-badge-ok" : "exec-badge-wait";
      return `<tr>
        <td><span class="exec-pill exec-pill-job">${bidi(row.specialty)}</span>${row.ctrLabel ? `<div class="exec-ctr">${bidi(row.ctrLabel)}</div>` : ""}</td>
        <td class="exec-num">${bidi(row.required)}</td>
        <td>${row.engineerNotes ? bidi(row.engineerNotes) : "—"}</td>
        <td class="exec-center"><span class="exec-badge ${badgeCls}">${planPrintText(row.supportStatus)}</span>${row.department ? `<div class="exec-dept">${bidi(row.department)}</div>` : ""}</td>
        <td>${chips}</td>
      </tr>`;
    })
    .join("");

  const vehiclesMarkup = vehicleRows
    .map((item) => {
      const badgeCls = item.supportStatus === "معتمد" ? "exec-badge-ok" : "exec-badge-wait";
      return `<tr>
        <td><span class="exec-pill exec-pill-vehicle">${bidi(item.name)}</span>${item.ctrLabel ? `<div class="exec-ctr">${bidi(item.ctrLabel)}</div>` : ""}</td>
        <td class="exec-num">${bidi(item.quantity)}</td>
        <td>${item.engineerNotes ? bidi(item.engineerNotes) : "—"}</td>
        <td class="exec-center"><span class="exec-badge ${badgeCls}">${planPrintText(item.supportStatus)}</span>${item.department ? `<div class="exec-dept">${bidi(item.department)}</div>` : ""}</td>
        <td>${item.supportNotes ? bidi(item.supportNotes) : "—"}</td>
      </tr>`;
    })
    .join("");

  const equipmentMarkup = equipmentRows
    .map((item) => {
      const badgeCls = item.supportStatus === "معتمد" ? "exec-badge-ok" : "exec-badge-wait";
      return `<tr>
        <td><span class="exec-cat">${bidi(item.category)}</span> <span class="exec-pill exec-pill-equip">${bidi(item.name)}</span>${item.ctrLabel ? `<div class="exec-ctr">${bidi(item.ctrLabel)}</div>` : ""}</td>
        <td class="exec-num">${bidi(item.quantity)}</td>
        <td>${item.engineerNotes ? bidi(item.engineerNotes) : "—"}</td>
        <td class="exec-center"><span class="exec-badge ${badgeCls}">${planPrintText(item.supportStatus)}</span>${item.department ? `<div class="exec-dept">${bidi(item.department)}</div>` : ""}</td>
        <td>${item.supportNotes ? bidi(item.supportNotes) : "—"}</td>
      </tr>`;
    })
    .join("");

  return `<section class="ops-report ops-sheet exec-plan" dir="${direction()}">
    <header class="exec-plan-header">
      <div class="exec-site-pill">${bidi(siteBadge)}</div>
      <h2>${bidi(title)}</h2>
      <p class="exec-sub">${bidi(plan.site_name)}${meta?.planNo ? ` · ${bidi(meta.planNo)}` : ""}${site?.location ? ` · ${bidi(site.location)}` : ""}</p>
    </header>

    <div class="strip">
      <div>${planPrintText("المطلوب")}<b>${jobRows.length ? requiredTotal : "—"}</b></div>
      <div>${planPrintText("المكلّفون")}<b>${assignedTotal}</b></div>
      <div>${planPrintText("النقص حسب التخصص")}<b>${jobRows.length ? jobRows.reduce((n,r)=>n+Math.max(0,r.required-r.assignedCount),0) : "—"}</b></div>
    </div>
    <div class="exec-steps">${stepsMarkup}</div>

    <table class="exec-meta-table">
      <tbody>
        <tr>
          <th>${planPrintText("نوع الخطة")}</th>
          <td class="tint-sky">${bidi(meta?.planType || ui("خطة أساسية"))}${meta?.planNo ? ` · ${bidi(meta.planNo)}` : ""}</td>
          <th>${planPrintText("الوصف")}</th>
          <td>${bidi(title)}</td>
        </tr>
        <tr>
          <th>${planPrintText("الموقع")}</th>
          <td class="tint-amber">${bidi(plan.site_name)}${site?.ctr_code ? ` (${bidi(site.ctr_code)})` : ""}</td>
          <th>${planPrintText("المهندس")}</th>
          <td>${bidi(meta?.engineerName || plan.applicant_name || "—")}</td>
        </tr>
        <tr>
          <th>${planPrintText("حالة التقدم")}</th>
          <td>${bidi(meta?.progressStatus || `${assignedTotal} / ${requiredTotal}`)}</td>
          <th>${planPrintText("منشئ الخطة")}</th>
          <td>${bidi(meta?.creatorName || plan.requested_by_name || "—")}</td>
        </tr>
        <tr>
          <th>${planPrintText("تاريخ الخطة")}</th>
          <td><time dir="ltr">${escapeHtml(plan.request_date)}</time></td>
          <th>${planPrintText("حالة الخطة")}</th>
          <td class="${issued ? "tint-green" : "tint-amber"}"><strong>${planPrintText(status)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="exec-notes-grid">
      <div class="exec-note-box exec-note-activities">
        <h4>${planPrintText("فعاليات اليوم")}</h4>
        <p>${escapeHtml(activitiesText)}</p>
      </div>
      <div class="exec-note-box">
        <h4>${planPrintText("ملاحظات هذا اليوم")}</h4>
        <p>${escapeHtml(dailyNotesText)}</p>
      </div>
    </div>

    <div class="exec-section-title exec-title-jobs"><span></span><h3>${planPrintText("الوظائف")} (${bidi(jobRows.length)})</h3></div>
    <table class="exec-table exec-table-jobs">
      <thead><tr><th>${planPrintText("العنصر")}</th><th>${planPrintText("الكمية")}</th><th>${planPrintText("ملاحظات المهندس")}</th><th>${planPrintText("حالة الدعم")}</th><th>${planPrintText("ملاحظات الدعم / الكادر المكلّف")}</th></tr></thead>
      <tbody>${jobsMarkup || `<tr><td colspan="5">${planPrintText("لا توجد وظائف مسجلة.")}</td></tr>`}</tbody>
    </table>

    ${vehicleRows.length ? `
    <div class="exec-section-title exec-title-vehicles"><span></span><h3>${planPrintText("المركبات")} (${bidi(vehicleRows.length)})</h3></div>
    <table class="exec-table exec-table-vehicles">
      <thead><tr><th>${planPrintText("المركبة")}</th><th>${planPrintText("الكمية")}</th><th>${planPrintText("ملاحظات المهندس")}</th><th>${planPrintText("حالة الدعم")}</th><th>${planPrintText("تفاصيل المركبة / السائق")}</th></tr></thead>
      <tbody>${vehiclesMarkup}</tbody>
    </table>` : ""}

    ${equipmentRows.length ? `
    <div class="exec-section-title exec-title-equip"><span></span><h3>${planPrintText("المعدات والمواد")} (${bidi(equipmentRows.length)})</h3></div>
    <table class="exec-table exec-table-equip">
      <thead><tr><th>${planPrintText("العنصر")}</th><th>${planPrintText("الكمية")}</th><th>${planPrintText("ملاحظات المهندس")}</th><th>${planPrintText("حالة الدعم")}</th><th>${planPrintText("ملاحظات الدعم")}</th></tr></thead>
      <tbody>${equipmentMarkup}</tbody>
    </table>` : ""}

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
  return `<section class="ops-report ops-sheet ops-workshop-day"><header class="ops-header"><div><span class="ops-kicker">${ui("EMAD_tc / الجرد اليومي للورش")}</span><h2>${escapeHtml(name)}</h2><p>${ui("سجل حضور الكادر")}</p></div><div class="ops-document"><b>${ui("تقرير الورشة اليومي")}</b><span>${escapeHtml(date)}</span></div></header><div class="ops-metrics">${metric("إجمالي الكادر", lines.length)}${metric("الحاضرون", present.length)}${metric("الغائبون", lines.length - present.length)}${metric("نسبة الحضور", `${lines.length ? Math.round(present.length / lines.length * 100) : 0}%`)}</div><div class="ops-section-label"><h3>${ui("كشف الحاضرين")}</h3><span>${present.length} موظف</span></div><table class="ops-roster"><thead><tr><th class="ops-num">#</th><th>${ui("اسم الموظف")}</th><th class="ops-num">${ui("الرقم الوظيفي")}</th><th>${ui("التخصص / الصفة")}</th><th>${ui("جهاز الدخول")}</th><th class="ops-num">${ui("وقت الدخول")}</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="ops-empty">لا يوجد حضور مسجل</td></tr>'}</tbody></table>${notes ? `<div class="ops-note"><b>${ui("ملاحظات الورشة")}</b><p>${escapeHtml(notes)}</p></div>` : ""}<div class="ops-workshop-end"><b>${ui("ملاحظات الإداري")}</b><div class="ops-writing-line"></div><div class="ops-writing-line"></div><p>${ui("توقيع إداري المشروع")}</p><footer class="ops-footer"><span>${ui("EMAD_tc · الجرد اليومي")}</span><span>${escapeHtml(name)} / ${escapeHtml(date)}</span></footer></div></section>`;
}
