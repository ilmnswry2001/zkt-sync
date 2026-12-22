export const fields = {
  employee_no: "التسلسل",
  full_name: "اسم الموظف",
  files: "ملفات الموظف",
  position: "المسمى الوظيفي",
  attendance_device_id: "Attendance Device ID",
  department_name: "القسم",
  timesheet: "ID Timesheet",
  nationality: "الجنسية",
  erp_no: "NO EM ERP",
  status: "مستمر بالعمل؟",
  degrees: "الشهادات الحاصل عليها",
  id_no: "ID NO.",
  course_nomination_form: "استمارة ترشيح دورة",
  course_nomination_date: "تاريخ الاستمارة",
  salary_structure: "Salary Structure",
  extra_positions: "المناصب الإضافية",
  progression: "التدرج الوظيفي",
  division: "الشعبة",
  salary_type: "نوع الراتب",
  tenure: "سنوات الخدمة",
  project: "المشاريع",
  executive_guidance_follow_up: "متابعة توجيهات الادارة العليا",
  executive_guidance_notes: "ملاحظات توجيهات الادارة",
  appointment_decision: "قرار التعيين",
  supervisor_group: "مجموعة المسؤول المباشر",
  blacklist: "حجز بالقائمة السوداء",
  appointment_decision_date: "تاريخ كتاب القرار",
  blacklist_notes: "ملاحظات الحجز",
  safety_passport_no: "رقم جواز السلامة",
  safety_passport_expiry: "تاريخ انتهاء جواز السلامة",
  safety_passport_status: "حالة جواز السلامة",
  hire_date: "تاريخ المباشرة",
  passport_name: "الاسم في الجواز",
  marital_status: "هل متزوج",
  marriage_docs: "تم استلام مستمسكات الزوجية",
  request1: "طلب 1",
  nationality_number: "رقم الجنسية",
  identity_or_passport_number: "رقم الهوية / الجواز",
  social_security_contract_number: "رقم العقد الضمان الاجتماعي",
  email_submission_date: "تاريخ الرفع بالإيميل",
  social_security_addition_nomination: "ترشيح للاضافة في الضمان الاجتماعي",
  ctr_code: "رقم العقد الموظف",
  employee_contract_nomination: "ترشيح لعمل عقد الموظف",
  last_working_day: "آخر يوم عمل",
  clearance_date: "تاريخ براءة الذمة",
  phone1: "هاتف 1",
  phone2: "هاتف 2",
  employment_form: "استمارة التوظيف",
  request2: "طلب 2",
  request3: "طلب 3",
  basic_safety_course: "دورة السلامة الأساسية",
  policies_undertaking: "تعهد السياسات",
  identity_residence_copy: "نسخة الهوية+السكن",
  paper_electronic_photos: "صور ورقية والكترونية",
  safety_passport_copy: "نسخة جواز السلامة",
  passport_copy: "نسخة جواز السفر",
  visa_copy: "نسخة الفيزة",
  cv_copy: "السيرة الذاتية",
  driving_license: "جواز قيادة",
  graduation_certificate: "وثيقة التخرج",
  course_done: "اكمال الدورة",
  roo: "ROO Safety Passport",
  approval: "موافقة الإدارة",
  address: "عنوان السكن",
  birth_date: "المواليد",
  data_entry_by: "مدخل البيانات",
  emailed: "تم الرفع بالإيميل",
  nomination_field: "حقل الترشيح",
  rumaila_courses: "الدورات الرميلة التي حصل عليها",
  response: "حالة الرد دورة سلامة بالإيميل",
  upload_notes: "ملاحظات الرفع",
  notes: "ملاحظات 1",
  last_review_date: "تاريخ آخر مراجعة",
  last_review_notes: "ملاحظات آخر مراجعة",
  course_date: "موعد الدورة",
  notes_2: "ملاحظات 2",
  last_evaluation_date: "تاريخ آخر تقييم",
  last_evaluation_score: "درجة آخر تقييم",
};
export type Key = keyof typeof fields;
export const keys = Object.keys(fields) as Key[];
export const hidden = new Set<Key>([
  "timesheet",
  "degrees",
  "extra_positions",
  "progression",
  "division",
  "tenure",
  "supervisor_group",
  "blacklist",
  "blacklist_notes",
  "marital_status",
  "marriage_docs",
  "request1",
  "request2",
  "request3",
  "course_done",
  "roo",
  "approval",
  "emailed",
  "response",
  "course_date",
]);
export const defaults = keys.filter((k) => !hidden.has(k));
export const checks = keys.filter((_, i) => i === 47 || (i >= 50 && i <= 59));
export type Person = Record<Key, string | null> & {
  id: string;
  employee_no: string;
  full_name: string;
  department_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  paper_count: number;
  paper: boolean;
  digital: boolean;
  last_check: string | null;
};
export const editable = new Set<Key>([
  "phone1",
  "phone2",
  "address",
  "nationality",
  "passport_name",
  "safety_passport_no",
  "safety_passport_expiry",
  "notes",
  "notes_2",
  "last_review_notes",
  "last_review_date",
  "upload_notes",
  "executive_guidance_follow_up",
  "executive_guidance_notes",
  "course_nomination_form",
  "course_nomination_date",
  ...checks,
]);
export const escapeSearch = (s: string) =>
  s
    .trim()
    .replace(/[\\%_*]/g, (m) => "\\" + m)
    .replaceAll('"', '\\"');
export function matchPerson(rows: Person[], erp: string, id: string) {
  const found = rows.filter((r) => (erp && r.erp_no === erp) || (id && r.id_no === id));
  if (!found.length) return null;
  const row = found[0];
  if (found.length !== 1 || (erp && row.erp_no !== erp) || (id && row.id_no !== id))
    return "review";
  return row;
}
export const display = (k: Key, v: string | null) =>
  k === "status" ? ({ active: "نشط", inactive: "غير نشط", terminated: "منتهي" }[v ?? ""] ?? v) : v;
