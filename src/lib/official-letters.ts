import { supabase } from "@/integrations/supabase/client";
export const kinds: Record<string, string> = {
  bonus: "مكافأة",
  difference: "فرق راتب",
  other: "مستحق مالي آخر",
  memo: "كتاب إداري عام",
};
export const labels: Record<string, string> = {
  draft: "مسودة",
  manager: "بانتظار رئيس القسم",
  ceo: "بانتظار مدير الشركة",
  approved: "معتمد",
  posted: "مرحّل",
  paid: "مصروف",
  rejected: "مرفوض",
  returned: "معاد للتعديل",
  submit: "إرسال",
  return: "إعادة للتعديل",
  approve: "اعتماد المدير",
  sign: "اعتماد القسم",
  reject: "رفض",
  pay: "تأكيد الصرف المستقل",
  post: "ترحيل للراتب",
};
export type Person = {
  employee: string;
  name: string;
  emp_no: string;
  position: string;
  department: string;
  dept: string;
  amount: string | number;
  note?: string;
};
export type Attachment = { id?: string; filename: string; mime: string; data?: string };
export type Entry = {
  id: number;
  actor: string;
  action: string;
  at: string;
  signer: string;
  version: number;
  dept?: string;
  reason?: string;
};
export type Doc = {
  id?: string;
  version?: number;
  ref?: string;
  request?: string;
  title: string;
  subject: string;
  destination: string;
  body: string;
  notes: string;
  issued: string;
  organization?: string;
  due: string;
  target: string;
  kind: string;
  stage: string;
  separate: boolean;
  items: Person[];
  files?: Attachment[];
  events?: Entry[];
};
export type Detail = {
  gaps?: string[];
  own?: boolean;
  beneficiary?: boolean;
  routing?: { department: string; reviewers: { name: string; reason: string | null }[] }[];

  doc: Doc;
  final?: Doc;
  legacy: boolean;
  edit: boolean;
  returnable: boolean;
  departments?: string[];
  approve: boolean;
  pay: boolean;
  limited: boolean;
};
export type Row = Pick<Doc, "title" | "kind" | "stage" | "due" | "target"> & {
  id: string;
  serial: number;
  employee: string;
  emp_no: string;
  department: string;
  separate: boolean;
  name: string;
  qty: number;
  amount: number;
  pending: boolean;
  needs_routing?: boolean;
};
export type List = {
  canCreate?: boolean;
  admin?: boolean;
  rows: Row[];
  stats: Record<string, number>;
  count: number;
  total: number;
  finance: boolean;
};
export const money = (n: number | string) => Number(n).toLocaleString("en-US");
export const total = (doc: Doc) => doc.items.reduce((n, i) => n + Number(i.amount), 0);
export const stamp = (s: string) =>
  new Date(s).toLocaleString("ar-IQ", {
    timeZone: "Asia/Baghdad",
    dateStyle: "short",
    timeStyle: "short",
  });
export async function letters<T>(action: string, params: object = {}): Promise<T> {
  const { data, error } = await (supabase as any).rpc("official_letters", {
    p: { ...params, action },
  });
  if (error)
    throw new Error(
      error.code === "PGRST202"
        ? "تحتاج الكتب إلى تفعيل ترحيل قاعدة البيانات"
        : error.code === "42501"
          ? "هذا الإجراء غير متاح لحسابك"
          : error.code === "23505"
            ? "سبق تسجيل المعاملة أو تكرر الموظف"
            : error.message,
    );
  return data;
}
export function words(n: number) {
  const unit = [
    "",
    "واحد",
    "اثنان",
    "ثلاثة",
    "أربعة",
    "خمسة",
    "ستة",
    "سبعة",
    "ثمانية",
    "تسعة",
    "عشرة",
    "أحد عشر",
    "اثنا عشر",
  ];
  const tens = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
  const scales = [
    ["", "", ""],
    ["ألف", "ألفان", "آلاف"],
    ["مليون", "مليونان", "ملايين"],
    ["مليار", "ملياران", "مليارات"],
    ["تريليون", "تريليونان", "تريليونات"],
  ];
  const chunks: string[] = [];
  for (let j = 0; n > 0; j++, n = Math.floor(n / 1000)) {
    const v = n % 1000;
    if (!v) continue;
    const h = Math.floor(v / 100),
      t = v % 100;
    const low =
      t < 13
        ? unit[t]
        : t < 20
          ? unit[t % 10] + " عشر"
          : [unit[t % 10], tens[Math.floor(t / 10)]].filter(Boolean).join(" و");
    const part = [
      [
        "",
        "مائة",
        "مائتان",
        "ثلاثمائة",
        "أربعمائة",
        "خمسمائة",
        "ستمائة",
        "سبعمائة",
        "ثمانمائة",
        "تسعمائة",
      ][h],
      low,
    ]
      .filter(Boolean)
      .join(" و");
    chunks.unshift(!j ? part : v <= 2 ? scales[j][v - 1] : part + " " + scales[j][v <= 10 ? 2 : 0]);
  }
  return chunks.join(" و") + " دينار عراقي فقط لا غير";
}
