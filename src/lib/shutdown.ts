export const shifts = {
  regular: { label: "اعتيادي", hours: 0, span: "05:00 – 13:30" },
  day: { label: "نهاري", hours: 10, span: "05:00 – 17:00" },
  night: { label: "ليلي", hours: 10, span: "17:00 – 05:00 +1" },
  double: { label: "مزدوج", hours: 20, span: "05:00 – 05:00 +1" },
  extended: { label: "ممتد", hours: 25, span: "05:00 – 13:30 +1" },
};
export type Shift = keyof typeof shifts;
export type Punch = {
  id: string;
  verify_time: string;
  status: number | null;
  device_id: string;
  is_suspicious: boolean;
};
export function classify(day: string, logs: Punch[]) {
  const base = Date.parse(day + "T00:00:00+03:00");
  const times = logs
    .map((p) => ({ ...p, minute: Math.floor((Date.parse(p.verify_time) - base) / 60000) }))
    .sort(
      (a, b) => Date.parse(a.verify_time) - Date.parse(b.verify_time) || a.id.localeCompare(b.id),
    );
  // Baghdad workday. The two midnight scans are administrative, not a break.
  const near = (n: number, target: number) => Math.abs(n - target) <= 60;
  // Keep the earliest scan per 60-second group and reserve every ID for audit.
  const window: ((typeof times)[number] & { ids: string[] })[] = [];
  for (const p of times) {
    if (p.minute < 240 || p.minute > 2310) continue;
    const first = window.at(-1);
    if (
      first &&
      !(first.minute < 1440 && p.minute >= 1440) &&
      Date.parse(p.verify_time) - Date.parse(first.verify_time) <= 60000
    ) {
      first.ids.push(p.id);
      first.is_suspicious ||= p.is_suspicious;
    } else window.push({ ...p, ids: [p.id] });
  }
  const today = window.filter((p) => p.minute < 1440);
  const start = today.find((p) => near(p.minute, 300) || near(p.minute, 1020));
  const night = !!start && near(start.minute, 1020);
  const before = today.filter((p) => p.minute >= 1380);
  const after = window.filter((p) => p.minute >= 1440 && p.minute <= 1500);
  const bridge = before.length > 0 && after.length > 0;
  const overnight = night || before.length > 0;
  const morning = window.find((p) => near(p.minute, 1740));
  // A 05:00 scan ends the overnight shift, even on devices that only emit status 0.
  // Never consume a later checkout as a 32h extension when this scan exists.
  const cutoff = morning ? window.indexOf(morning) + 1 : window.length;
  const punches = overnight && start ? window.slice(0, cutoff) : today;
  const last = punches.at(-1);
  const minutes = start && last ? last.minute - start.minute : 0;
  let kind: Shift | null = null;
  let issue = "لا توجد بصمة دخول مطابقة";
  if (start && last) {
    const elapsed = (Date.now() - base) / 60000;
    // Keep every raw ID for audit. Repeated scans in a three-minute cluster
    // represent one transition, except across the midnight boundary.
    const transitions: typeof punches = [];
    for (const p of punches) {
      const prior = transitions.at(-1);
      if (!prior || p.minute - prior.minute > 3 || (prior.minute < 1440 && p.minute >= 1440))
        transitions.push(p);
    }
    const simple = transitions.length === 2;
    const crossed =
      bridge &&
      transitions.length === 4 &&
      transitions[1].minute >= 1380 &&
      transitions[1].minute < 1440 &&
      transitions[2].minute >= 1440 &&
      transitions[2].minute <= 1500;
    if (punches.some((p) => p.is_suspicious)) issue = "بصمة تستلزم التدقيق";
    else if (punches[0] !== start || start.status === 1) issue = "راجع بصمة الدخول";
    else if (!night && simple && near(last.minute, 810)) kind = "regular";
    else if (!night && simple && near(last.minute, 1020)) kind = "day";
    else if (night && (simple || crossed) && near(last.minute, 1740)) kind = "night";
    else if (!night && crossed && near(last.minute, 1740)) kind = "double";
    else if (!night && crossed && near(last.minute, 2250)) kind = "extended";
    else if (transitions.length === 1)
      issue = elapsed < (night ? 1800 : 1440) ? "قيد الدوام · بانتظار الخروج" : "خروج غير مسجّل";
    else if (before.length && !after.length)
      issue = elapsed <= 1500 ? "بانتظار بصمة بعد منتصف الليل" : "بصمة ما بعد منتصف الليل ناقصة";
    else if (bridge && last.minute <= 1500)
      issue =
        elapsed <= (night ? 1800 : 2310)
          ? "استمرار بعد منتصف الليل · بانتظار الخروج"
          : "خروج غير مسجّل";
    else issue = "تسلسل غير مكتمل أو حركات متعارضة";
  }
  return {
    kind,
    punches,
    rawIds: punches.flatMap((p) => p.ids),
    minutes,
    issue: kind ? "" : issue,
  };
}
export function clock(minutes: number) {
  return (
    String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
  );
}
