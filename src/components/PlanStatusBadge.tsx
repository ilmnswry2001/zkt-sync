import { CircleCheck, Clock3, FileCheck2, UsersRound } from "lucide-react";
import { WorkflowBadge } from "@/components/ui/workflow-badge";
import { ui } from "@/lib/ui-language";
import { planStatusLabel } from "@/lib/work-plan-status";

type PlanStatus = keyof typeof planStatusLabel;

const presentation = {
  requested: { icon: Clock3, tone: "primary" },
  planning_approved: { icon: CircleCheck, tone: "success" },
  management_review: { icon: UsersRound, tone: "warning" },
  finalized: { icon: FileCheck2, tone: "success" },
} as const;

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  return (
    <WorkflowBadge kind="status" {...presentation[status]}>
      {ui(planStatusLabel[status])}
    </WorkflowBadge>
  );
}
