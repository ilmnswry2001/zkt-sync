import test from "node:test";
import assert from "node:assert/strict";
import { seedReport } from "./site-report-defaults.ts";
const rows = [
  {id:"w",kind:"worker_specialty",item_name:"worker",site_count:null,workshop_count:null,total_count:0},
  {id:"e",kind:"equipment_type",item_name:"truck",site_count:null,workshop_count:null,total_count:0},
];
const plan = {specialties:[{specialty:"worker",quantity:8}],request_notes:null,
  final_plan:{specialties:[{specialty:"worker",quantity:3,heavy_equipment:true,equipment_name:"Truck",equipment_quantity:2},
    {specialty:"worker",quantity:1},{specialty:"unknown",quantity:7}]}};
test("final quantities, equipment and unmatched names",()=>{
  const draft=seedReport(rows,plan,false);
  assert.deepEqual(draft.unmatched,["unknown"]);
  assert.equal(draft.rows[0].site_count,4);
  assert.equal(draft.rows[0].workshop_count,0);
  assert.equal(draft.rows[1].total_count,2);
});
test("keep saved edits, including zero and omitted rows",()=>{
  const actual=[{...rows[0],site_count:0,workshop_count:2},rows[1]];
  assert.deepEqual(seedReport(actual,plan,true).rows,actual);
  assert.deepEqual(seedReport(rows,null,false).rows,rows);
});
test("no ambiguous match, explicit zero preserved",()=>{
  const source={...plan,final_plan:null,specialties:[{specialty:"worker",quantity:0}]};
  assert.equal(seedReport(rows,source,false).rows[0].site_count,0);
  assert.equal(seedReport([...rows,rows[0]],source,false).counts.size,0);
});
