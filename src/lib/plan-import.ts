import {
  serializePlanMeta,
  splitItemAndCtr,
  splitSupportNames,
  type PlanMetadataPayload,
  type PlanResourceCategory,
  type PlanResourceItem,
} from "./plan-presentation.ts";

type Row = (string | number | Date | null | undefined)[];

function records(rows: Row[], columns: string[], optionalColumns: string[] = []) {
  const [head, ...body] = rows;
  const requiredIndexes = columns.map(
    (name) => head?.findIndex((v) => String(v).trim() === name) ?? -1,
  );
  if (requiredIndexes.includes(-1)) {
    throw Error("عمود مفقود: " + columns[requiredIndexes.indexOf(-1)]);
  }
  const optionalIndexes = optionalColumns.map(
    (name) => head?.findIndex((v) => String(v).trim() === name) ?? -1,
  );
  const allIndexes = [...requiredIndexes, ...optionalIndexes];

  return body
    .filter((row) => row.some((v) => v != null && v !== ""))
    .map((row) =>
      allIndexes.map((i) => {
        if (i === -1) return "";
        const v = row[i];
        return v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").trim();
      }),
    );
}

export type ParsedImportedPlan = {
  id: string;
  date: string;
  location: string;
  project: string;
  executionLocation: string;
  activities: string;
  dailyNotes: string;
  engineerName: string;
  creatorName: string;
  planType: string;
  planStatusLabel: string;
  progressStatus: string;
  notes: string;
  jobs: Map<string, number>;
  jobItems: PlanResourceItem[];
  vehicleItems: PlanResourceItem[];
  equipmentItems: PlanResourceItem[];
  count: number;
};

export function parsePlans(headers: Row[], details: Row[]): ParsedImportedPlan[] {
  const plans = new Map<string, ParsedImportedPlan>();

  const headerRows = records(
    headers,
    [
      "رقم الخطة",
      "التاريخ",
      "الموقع",
      "وصف المشروع",
      "موقع التنفيذ",
      "فعاليات اليوم",
      "ملاحظات اليوم",
      "المهندس",
    ],
    ["منشئ الخطة", "النوع", "حالة الخطة", "حالة التقدم"],
  );

  for (const [
    id,
    date,
    location,
    project,
    execution,
    activities,
    dailyNotes,
    engineer,
    creatorName,
    planType,
    planStatusLabel,
    progressStatus,
  ] of headerRows) {
    if (
      !id ||
      plans.has(id) ||
      !project ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    ) {
      throw Error("رقم مكرر أو بيانات خطة غير صالحة " + id);
    }

    plans.set(id, {
      id,
      date,
      location,
      project,
      executionLocation: execution,
      activities: activities === "-" ? "" : activities,
      dailyNotes: dailyNotes === "-" ? "" : dailyNotes,
      engineerName: engineer === "-" ? "" : engineer,
      creatorName: creatorName === "-" ? "" : creatorName,
      planType: planType || "خطة أساسية",
      planStatusLabel: planStatusLabel || "",
      progressStatus: progressStatus || "",
      notes: "",
      jobs: new Map(),
      jobItems: [],
      vehicleItems: [],
      equipmentItems: [],
      count: 0,
    });
  }

  const detailRows = records(
    details,
    ["رقم الخطة", "الفئة", "العنصر", "الكمية", "ملاحظات المهندس"],
    ["حالة الدعم", "القسم", "ملاحظات الدعم", "الموقع"],
  );

  for (const [
    id,
    categoryRaw,
    raw,
    qty,
    note,
    supportStatus,
    department,
    supportNotes, detailSite,
  ] of detailRows) {
    const plan = plans.get(id);
    const { name, ctrLabel } = splitItemAndCtr(raw);
    if (!plan || (detailSite && key(detailSite)!==key(plan.location)) || !name || !categoryRaw || !/^[1-9]\d{0,8}$/.test(qty)) {
      throw Error("راجع بيانات البند أو كميته في " + id + " " + name);
    }
    plan.count++;

    if (!["الوظائف","المركبات","المعدات","المواد"].includes(categoryRaw)) throw Error("فئة غير معروفة في "+id);
    const category = (
      ["الوظائف", "المركبات", "المعدات", "المواد"].includes(categoryRaw)
        ? categoryRaw
        : "المعدات"
    ) as PlanResourceCategory;

    const item: PlanResourceItem = {
      category,
      name,
      ctrLabel,
      quantity: Number(qty),
      engineerNotes: note === "--" || note === "-" ? "" : note,
      supportStatus: supportStatus || "قيد الانتظار",
      department: department.replace(/^قسم (الوظيفة|المركبة|المعدة|المادة):\s*/u, "").trim(),
      supportNotes: supportNotes === "--" || supportNotes === "-" ? "" : supportNotes,
      assignedNames: category === "الوظائف" ? splitSupportNames(supportNotes) : [],
    };

    if (category === "الوظائف") {
      plan.jobs.set(name, (plan.jobs.get(name) ?? 0) + Number(qty));
      plan.jobItems.push(item);
    } else if (category === "المركبات") {
      plan.vehicleItems.push(item);
    } else {
      plan.equipmentItems.push(item);
    }
  }

  if (!plans.size) throw Error("لا توجد خطط في الملف");

  for (const plan of plans.values()) {
    const meta: PlanMetadataPayload = {
      planNo: plan.id,
      executionLocation: plan.executionLocation,
      projectDescription: plan.project,
      activities: plan.activities,
      dailyNotes: plan.dailyNotes,
      engineerName: plan.engineerName,
      creatorName: plan.creatorName,
      planType: plan.planType,
      planStatusLabel: plan.planStatusLabel,
      progressStatus: plan.progressStatus,
      jobs: plan.jobItems,
      vehicles: plan.vehicleItems,
      equipment: plan.equipmentItems,
    };

    const humanSummary = [
      `[Excel ${plan.id}]`,
      plan.project,
      plan.location,
      plan.executionLocation,
      plan.engineerName,
      plan.activities,
      plan.dailyNotes,
    ]
      .filter((v) => v && v !== "-")
      .join("\n");

    plan.notes = `${humanSummary}\n\n${serializePlanMeta(meta)}`;
  }

  return Array.from(plans.values());
}

export async function readPlans(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
    throw Error("اختر ملف xlsx بحجم لا يتجاوز 5 ميغابايت");
  }
  return readAlternate(await file.arrayBuffer());
}

async function readAlternate(bytes: ArrayBuffer) {
  const { read, utils } = await import("xlsx");
  const book = (() => {
    try {
      return read(bytes, {
        type: "array",
        cellDates: true,
        cellFormula: true,
        cellHTML: false,
        sheetRows: 10002,
        sheets: ["خطط الأعمال", "تفاصيل البنود"],
      });
    } catch {
      throw Error("تعذر قراءة الملف. احفظه بصيغة Excel (.xlsx) وأعد المحاولة.");
    }
  })();
  function rows(name: string) {
    const sheet = book.Sheets?.[name];
    if (!sheet?.["!ref"]) throw Error("تحقق من وجود ورقة غير فارغة باسم " + name);
    const range = utils.decode_range(sheet["!ref"]);
    if (range.e.r >= 10001 || range.e.c >= 100) throw Error("راجع حجم الورقة: " + name);
    const data: Row[] = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const row: Row = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = sheet[utils.encode_cell({ r, c })];
        if (!cell) continue;
        if (cell.f != null || cell.F != null || cell.t === "e") {
          throw Error("استخدم قيماً ثابتة في " + name);
        }
        row[c] = cell.v;
      }
      if (row.length) data.push(row);
    }
    return data;
  }
  return parsePlans(rows("خطط الأعمال"), rows("تفاصيل البنود"));
}

const key = (s?:string|null) => (s ?? "").trim().replace(/\s+/g," ").toLowerCase();
export function matchSiteId(plan: Pick<ParsedImportedPlan,"location"|"project">,
  sites: readonly {id:string;name:string;ctr_code?:string|null;description?:string|null;status?:string}[]) {
  const location = key(plan.location), project = key(plan.project);
  if (!location || !project) return "";
  const matches = sites.filter(s => (!s.status || s.status==="active") &&
    (key(s.name)===location || key(s.ctr_code)===location) &&
    (key(s.ctr_code)===project || key(s.description)===project || key(s.name)===project));
  return matches.length===1 ? matches[0].id : "";
}
