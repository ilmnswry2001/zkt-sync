import { projectCostVariancePercent } from "./project-execution-costs.ts";
import { roundIqd } from "./site-material-costs.ts";

export type FinancialSnapshot = {
  budget: number | null;
  canEditBudget: boolean;
  syncedAt: string;
  approvedReports: number;
  fixedLabor:number;
  cumulativeFixedLabor:number;
  pendingTotal:number;
  unverified:number;
  changed:number;
  pending:{day:string;biometric:boolean}[];
  days:{day:string;id:string;amount:number;verified:boolean;changed:boolean}[];
  crew: { name:string;period_count:number;rate:number;cost:number }[];
  materials: {
    period_cost: number;
    cumulative_cost: number;
    period_unpriced: number;
    cumulative_unpriced: number;
  };
};

export function calculateProjectFinancials(snapshot: FinancialSnapshot) {
  const crew=snapshot.crew.map(item=>({name:item.name,count:item.period_count,dailyRate:item.rate,cost:item.cost}));
  const labor=roundIqd(snapshot.fixedLabor);
  const material=snapshot.materials.period_cost;
  const cumulativeLabor=roundIqd(snapshot.cumulativeFixedLabor);
  const incomplete=!!(snapshot.pendingTotal || snapshot.changed || snapshot.unverified || snapshot.materials.cumulative_unpriced);
  const cumulativeMaterial = snapshot.materials.cumulative_cost;
  const cumulativeActual = roundIqd(cumulativeLabor + cumulativeMaterial);
  const budget = snapshot.budget && snapshot.budget > 0 ? snapshot.budget : null;
  return {
    crew,days:snapshot.days,pending:snapshot.pending,incomplete,
    budget,
    labor,
    material,
    actual: roundIqd(labor + material),
    cumulativeLabor,
    cumulativeMaterial,
    cumulativeActual,
    varianceAmount: budget === null ? null : roundIqd(cumulativeActual - budget),
    variancePercent: budget === null ? null : projectCostVariancePercent(cumulativeActual, budget),
    status: incomplete ? ("review" as const) :
      budget === null
        ? ("unbudgeted" as const)
        : cumulativeActual > budget
          ? ("over" as const)
          : cumulativeActual >= budget * 0.8
            ? ("warning" as const)
            : ("safe" as const),
  };
}
