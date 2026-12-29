import test from "node:test";
import assert from "node:assert/strict";
import { calculateProjectFinancials, type FinancialSnapshot } from "./project-financials.ts";

const fixture: FinancialSnapshot = {
  budget: 100_000,
  canEditBudget: false,
  syncedAt: "",
  approvedReports: 1,fixedLabor:30000,cumulativeFixedLabor:60000,pendingTotal:0,unverified:0,changed:0,pending:[],days:[],
  crew: [{ name: "عامل", period_count: 1, rate:30000,cost:30000 }],
  materials: {
    period_cost: 10_000,
    cumulative_cost: 20_000,
    period_unpriced: 0,
    cumulative_unpriced: 0,
  },
};
const totals = (budget: number | null) => calculateProjectFinancials({ ...fixture, budget });

test("uses frozen daily approvals and combines period costs separately from contract-to-date spend", () => {
  const result = totals(100_000);
  assert.equal(result.labor, 30_000);
  assert.equal(result.material, 10_000);
  assert.equal(result.actual, 40_000);
  assert.equal(result.cumulativeActual, 80_000);
  assert.equal(result.varianceAmount, -20_000);
  assert.equal(result.variancePercent, -20);
  assert.equal(result.status, "warning");
});

test("handles the 80 and 100 percent boundaries, overspending and missing budgets", () => {
  assert.equal(totals(100_001).status, "safe");
  assert.equal(totals(80_000).status, "warning");
  assert.equal(totals(80_000).variancePercent, 0);
  assert.equal(totals(40_000).status, "over");
  assert.equal(totals(40_000).variancePercent, 100);
  assert.equal(totals(null).variancePercent, null);
  assert.equal(totals(0).status, "unbudgeted");
});

test("pending biometric attendance is not priced or marked safe",()=>{
 const r=calculateProjectFinancials({...fixture,pendingTotal:1,pending:[{day:'2026-12-01',biometric:true}],crew:[],fixedLabor:0,approvedReports:0});
 assert.equal(r.status,"review");assert.equal(r.actual,10000);assert.equal(r.pending.length,1);
});
test("different historical rates stay separate and later corrections remain flagged",()=>{
 const r=calculateProjectFinancials({...fixture,changed:1,crew:[...fixture.crew,{name:"عامل",period_count:1,rate:35000,cost:35000}],fixedLabor:65000,cumulativeFixedLabor:65000});
 assert.equal(r.crew.length,2);assert.equal(r.labor,65000);assert.equal(r.status,"review");
});