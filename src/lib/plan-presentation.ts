import { normalizePersonName, normalizeStaffAssignments } from "./planning-staff.ts";

export type PlanResourceCategory = "الوظائف" | "المركبات" | "المعدات" | "المواد";

export type PlanResourceItem = {
  category: PlanResourceCategory;
  name: string;
  ctrLabel: string;
  quantity: number;
  engineerNotes: string;
  supportStatus: string;
  department: string;
  supportNotes: string;
  assignedNames: string[];
};

export type PlanMetadataPayload = {
  planNo?: string;
  executionLocation?: string;
  projectDescription?: string;
  activities?: string;
  dailyNotes?: string;
  engineerName?: string;
  creatorName?: string;
  planType?: string;
  planStatusLabel?: string;
  progressStatus?: string;
  vehicles?: PlanResourceItem[];
  equipment?: PlanResourceItem[];
  jobs?: PlanResourceItem[];
};

const META_START = "[PLAN_META]";
const META_END = "[/PLAN_META]";

export function serializePlanMeta(meta: PlanMetadataPayload): string {
  const { jobs, vehicles, equipment, ...header } = meta;
  const dictionary:string[]=[];
  const ref=(v:string)=>{
    if (!dictionary.includes(v)) dictionary.push(v);
    return dictionary.indexOf(v);
  };
  const lines = [...(jobs ?? []), ...(vehicles ?? []), ...(equipment ?? [])].map(i =>
    [ref(i.category),i.name,i.quantity,ref(i.ctrLabel),i.engineerNotes,ref(i.supportStatus),ref(i.department),i.supportNotes.replace(/\[[+\d •-]+\]/gu,"").trim()]);
  return `${META_START}${JSON.stringify({...header,lines,dictionary})}${META_END}`;
}

export function extractPlanMeta(rawNotes?: string | null): {
  meta: PlanMetadataPayload | null;
  cleanNotes: string;
} {
  if (!rawNotes) return { meta: null, cleanNotes: "" };
  const startIdx = rawNotes.indexOf(META_START);
  const endIdx = rawNotes.indexOf(META_END);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return { meta: null, cleanNotes: rawNotes.trim() };
  }
  const jsonStr = rawNotes.slice(startIdx + META_START.length, endIdx).trim();
  const before = rawNotes.slice(0, startIdx).trim();
  const after = rawNotes.slice(endIdx + META_END.length).trim();
  const cleanNotes = [before, after].filter(Boolean).join("\n").trim();
  try {
    const parsed = JSON.parse(jsonStr) as PlanMetadataPayload & {lines?: unknown[][];dictionary?:string[]};
    if (Array.isArray(parsed.lines)) {
      parsed.jobs=[];parsed.vehicles=[];parsed.equipment=[];
      for (const line of parsed.lines) {
        if (!Array.isArray(line) || line.length!==8) throw Error();
        const [category,name,qty,ctrLabel,engineerNotes,supportStatus,department,supportNotes] = line.map((v,i)=>[0,3,5,6].includes(i) ? String(parsed.dictionary?.[Number(v)] ?? "") : String(v));
        const list = category==="الوظائف" ? parsed.jobs : category==="المركبات" ? parsed.vehicles : parsed.equipment;
        list.push({category:category as PlanResourceCategory,name,quantity:Number(qty),ctrLabel,engineerNotes,supportStatus,department,supportNotes,
          assignedNames:category==="الوظائف"?splitSupportNames(supportNotes):[]});
      }
      delete parsed.lines; delete parsed.dictionary;
    }
    return { meta: parsed, cleanNotes };
  } catch {
    return { meta: null, cleanNotes: rawNotes.trim() };
  }
}

export function splitSupportNames(raw: string): string[] {
  const cleaned = raw.trim();
  if (!cleaned || cleaned === "--" || cleaned === "-" || cleaned === "تم") return [];
  return cleaned
    .split(/\r?\n\s*\r?\n/)
    .map((entry) => entry.replace(/\s+/g, " ").trim())
    .filter((entry) => entry && entry !== "--" && entry !== "-" && entry !== "S");
}

export function splitItemAndCtr(raw: string): { name: string; ctrLabel: string } {
  const parts = raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const name = parts[0] ?? "";
  const ctrLabel = parts.slice(1).join(" · ");
  return { name, ctrLabel };
}

type PlanSpecialtyLike = {
  specialty: string;
  quantity: number;
  notes?: string;
  heavy_equipment?: boolean;
  equipment_name?: string;
  equipment_quantity?: number;
  color?: string;
};

type PlanLike = {
  id: string;
  site_name: string;
  request_date: string;
  requested_by_name?: string | null;
  applicant_name?: string | null;
  status: string;
  specialties?: PlanSpecialtyLike[];
  assigned_staff?: unknown;
  request_notes?: string | null;
  planning_notes?: string | null;
  management_notes?: string | null;
  engineer_notes?: string | null;
  final_plan?: {
    title?: string;
    summary?: string;
    notes?: string;
    specialties?: PlanSpecialtyLike[];
  } | null;
};

export function resolvePlanPresentation(plan: PlanLike) {
  const { meta: reqMeta, cleanNotes: cleanRequestNotes } = extractPlanMeta(plan.request_notes);
  const { meta: finalMeta, cleanNotes: cleanFinalNotes } = extractPlanMeta(plan.final_plan?.notes);
  const meta = finalMeta ?? reqMeta;

  const issued = plan.status === "finalized";
  const specialtiesSource =
    issued && Array.isArray(plan.final_plan?.specialties)
      ? plan.final_plan!.specialties!
      : (plan.specialties ?? []);

  const assignedGroups = new Map(
    normalizeStaffAssignments(plan.assigned_staff).map((group) => [
      normalizePersonName(group.specialty),
      group,
    ]),
  );

  const metaJobsByName = new Map(
    (meta?.jobs ?? []).map((job) => [normalizePersonName(job.name), job]),
  );

  // Build unified Jobs/Specialties rows
  const jobRows = specialtiesSource.map((spec) => {
    const norm = normalizePersonName(spec.specialty);
    const group = assignedGroups.get(norm);
    const metaJob = metaJobsByName.get(norm);
    const employees = group?.employees.filter((e) => Boolean(e.full_name)) ?? [];
    const empNamesSet = new Set(employees.map((e) => e.full_name.toLocaleLowerCase("ar")));
    const legacyNames =
      group?.names.filter((n) => !empNamesSet.has(n.toLocaleLowerCase("ar"))) ?? [];
    const people = [
      ...employees.map((e) => ({
        name: e.full_name,
        number: e.employee_no,
        phone: e.phone ?? "",
      })),
      ...legacyNames.map((n) => ({ name: n, number: "", phone: "" })),
    ];

    const fallbackChips = people.length
      ? people.map((p) =>
          p.phone ? `${p.name} [${p.phone}]` : p.number ? `${p.name} (${p.number})` : p.name,
        )
      : (metaJob?.assignedNames ?? []);

    const required = Number(spec.quantity) || 0;
    const assignedCount = people.length;
    const isApproved =
      metaJob?.supportStatus === "معتمد";

    return {
      specialty: spec.specialty,
      ctrLabel: metaJob?.ctrLabel || "",
      required,
      assignedCount,
      people,
      displayChips: people.length ? fallbackChips : fallbackChips.map(name=>"المصدر · "+name),
      engineerNotes: spec.notes?.trim() || metaJob?.engineerNotes || "",
      department: metaJob?.department || "",
      supportStatus: metaJob?.supportStatus || (isApproved ? "معتمد" : "قيد الانتظار"),
      isApproved,
      color: spec.color || "#0f766e",
    };
  });

  // Vehicles: prefer structured meta.vehicles, plus any heavy_equipment from specialties
  const vehicleRows: PlanResourceItem[] = [...(meta?.vehicles ?? [])];
  for (const spec of specialtiesSource) {
    if (spec.heavy_equipment && spec.equipment_name?.trim()) {
      const alreadyListed = vehicleRows.some(
        (v) => normalizePersonName(v.name) === normalizePersonName(spec.equipment_name ?? ""),
      );
      if (!alreadyListed) {
        vehicleRows.push({
          category: "المركبات",
          name: spec.equipment_name.trim(),
          ctrLabel: "",
          quantity: Number(spec.equipment_quantity ?? 1) || 1,
          engineerNotes: spec.notes?.trim() || "",
          supportStatus: issued ? "معتمد" : "قيد المتابعة",
          department: spec.specialty,
          supportNotes: "",
          assignedNames: [],
        });
      }
    }
  }

  // Equipment & Materials: from meta.equipment
  const equipmentRows: PlanResourceItem[] = [...(meta?.equipment ?? [])];

  return {
    meta,
    cleanRequestNotes,
    cleanFinalNotes,
    issued,
    jobRows,
    vehicleRows,
    equipmentRows,
  };
}
