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
    .sort((a, b) => a.minute - b.minute || a.id.localeCompare(b.id));
  const near = (n: number, target: number) => Math.abs(n - target) <= 60;
  const start = times.find((p) => (near(p.minute, 300) || near(p.minute, 1020)) && p.status !== 1);
  const night = !!start && near(start.minute, 1020);
  const today = times.filter((p) => p.minute >= 240 && p.minute < 1380);
  const overnight = night || times.some((p) => p.minute >= 1380 && p.minute < 1440);
  const events = start
    ? times.filter((p) => p.minute >= start.minute && p.minute <= (overnight ? 2310 : 1379))
    : today;
  const end = events.findIndex((p, i) => i > 0 && p.status === 1 && !near(p.minute, 1440));
  const punches = end < 0 ? events : events.slice(0, end + 1);
  if (end < 0 && overnight && punches.length > 1) {
    const next = punches.findIndex((p) => near(p.minute, 1740));
    if (next > 0 && punches[next + 1] && near(punches[next + 1].minute, 1740))
      punches.splice(next + 1);
  }
  const last = punches.at(-1);
  const minutes = start && last ? last.minute - start.minute : 0;
  let kind: Shift | null = null;
  let issue = "بصمة ناقصة أو توقيت غير مطابق";
  if (start && last && minutes > 0) {
    const boundary = punches.slice(1, -1);
    const bridge =
      boundary.length === 2 &&
      boundary[0].minute >= 1380 &&
      boundary[0].minute < 1440 &&
      boundary[1].minute >= 1440 &&
      boundary[1].minute <= 1500 &&
      boundary[1].status !== 1;
    if (punches.some((p) => p.is_suspicious)) issue = "بصمة تستلزم التدقيق";
    else if (today.some((p) => p.minute < start.minute || p.minute > last.minute))
      issue = "حركات إضافية في نفس اليوم";
    else if (!night && punches.length === 2 && near(last.minute, 810)) kind = "regular";
    else if (!night && punches.length === 2 && near(last.minute, 1020)) kind = "day";
    else if (
      (bridge || (night && punches.length === 2 && last.status === 1)) &&
      near(last.minute, 1740)
    )
      kind = night ? "night" : "double";
    else if (!night && bridge && near(last.minute, 2250)) kind = "extended";
    else if (last.minute >= 1440) issue = "راجع تسلسل بصمات منتصف الليل والخروج";
  }
  return { kind, punches, minutes, issue: kind ? "" : issue };
}
export function clock(minutes: number) {
  return (
    String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
  );
}
