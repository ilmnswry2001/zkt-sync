import assert from "node:assert/strict";
import test from "node:test";
import { parsePlans } from "./plan-import.ts";
import { extractPlanMeta } from "./plan-presentation.ts";

test("parsePlans distinguishes الوظائف, المركبات, and المعدات and extracts assigned names", () => {
  const headers = [
    [
      "رقم الخطة",
      "التاريخ",
      "الموقع",
      "وصف المشروع",
      "موقع التنفيذ",
      "فعاليات اليوم",
      "ملاحظات اليوم",
      "المهندس",
      "منشئ الخطة",
      "النوع",
      "حالة الخطة",
      "حالة التقدم",
    ],
    [
      "TEST-001",
      "2026-12-17",
      "TEST01",
      "Demo project",
      "Site Work",
      "-",
      "Pre test line walk down",
      "Demo Engineer",
      "Demo Author",
      "خطة أساسية",
      "بانتظار موافقة الأقسام الساندة",
      "Active (Progress %: 81.32%)",
    ],
  ];

  const details = [
    [
      "رقم الخطة",
      "الموقع",
      "الفئة",
      "العنصر",
      "الكمية",
      "ملاحظات المهندس",
      "حالة الدعم",
      "القسم",
      "ملاحظات الدعم",
    ],
    [
      "TEST-001",
      "TEST01",
      "الوظائف",
      "امين مخزن\nغير داخل CTR",
      "1",
      "--",
      "معتمد",
      "قسم الوظيفة: LOGISTICS Department",
      "موظف تجريبي [0000000000]",
    ],
    [
      "TEST-001",
      "TEST01",
      "المركبات",
      "رافعة شوكية\nغير داخل CTR",
      "1",
      "--",
      "معتمد",
      "قسم المركبة: Logistics Department",
      "00001 - رافعة شوكية",
    ],
    [
      "TEST-001",
      "TEST01",
      "المعدات",
      "جهاز مراقبة الغاز\nغير داخل CTR",
      "2",
      "دراكر زون",
      "معتمد",
      "قسم المعدة: HSE Department",
      "Ok",
    ],
  ];

  const plans = parsePlans(headers, details);
  assert.equal(plans.length, 1);
  const plan = plans[0];
  assert.equal(plan.jobItems.length, 1);
  assert.equal(plan.vehicleItems.length, 1);
  assert.equal(plan.equipmentItems.length, 1);
  assert.deepEqual(plan.jobItems[0].assignedNames, ["موظف تجريبي [0000000000]"]);
  assert.equal(plan.jobItems[0].ctrLabel, "غير داخل CTR");
  assert.equal(plan.vehicleItems[0].name, "رافعة شوكية");
  assert.equal(plan.equipmentItems[0].quantity, 2);

  const { meta, cleanNotes } = extractPlanMeta(plan.notes);
  assert.equal(meta?.planNo, "TEST-001");
  assert.equal(meta?.vehicles?.length, 1);
  assert.equal(meta?.equipment?.length, 1);
  assert.ok(!cleanNotes.includes("[PLAN_META]"));
});

import { matchSiteId } from "./plan-import.ts";
test("batch keeps resources and excludes unmatched and ambiguous projects", () => {
  const plans = parsePlans([
    ["رقم الخطة","التاريخ","الموقع","وصف المشروع","موقع التنفيذ","فعاليات اليوم","ملاحظات اليوم","المهندس"],
    ...["A","B","C"].map(id=>[id,"2026-12-17","Site 1","Project "+id,"Site","-","-","Demo"])
  ],[
    ["رقم الخطة","الفئة","العنصر","الكمية","ملاحظات المهندس","حالة الدعم","القسم","ملاحظات الدعم"],
    ...["A","B","C"].flatMap(id=>["الوظائف","المركبات","المعدات"].map(category=>[id,category,"Demo",1,"--","قيد الانتظار","Test","موظف تجريبي"]))
  ]);
  const sites=["A","C","C"].map((v,i)=>({name:"Site 1",ctr_code:"Project "+v,id:String(i)}));
  assert.deepEqual(plans.map(p=>matchSiteId(p,sites)),["0","",""]);
  const {meta}=extractPlanMeta(plans[0].notes);
  assert.deepEqual(meta?.jobs?.[0].assignedNames,["موظف تجريبي"]);
  assert.equal(meta?.vehicles?.length,1);
  assert.equal(meta?.equipment?.length,1);
});
