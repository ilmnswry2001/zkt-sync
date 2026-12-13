import type { ReactNode } from "react";
import { TriangleAlert, type LucideIcon } from "lucide-react";
import { badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const tones = {
  primary: "border-primary/30 bg-primary/5 text-primary",
  success: "border-success/30 bg-success/5 text-success",
  warning: "border-warning/30 bg-warning/5 text-warning",
  danger: "border-destructive/30 bg-destructive/5 text-destructive dark:text-red-300",
};

type WorkflowBadgeProps = { children: ReactNode } & (
  | { kind: "action" }
  | { kind: "status"; icon: LucideIcon; tone: keyof typeof tones }
  | { kind: "alert" }
);

// A read-only label. The surrounding workflow owns actions, counts and permissions.
export function WorkflowBadge(props: WorkflowBadgeProps) {
  const Icon = props.kind === "status" ? props.icon : props.kind === "alert" ? TriangleAlert : null;
  const tone = props.kind === "status" ? props.tone : props.kind === "alert" ? "danger" : "primary";

  return (
    <span
      data-workflow-badge={props.kind}
      className={cn(
        badgeVariants({ variant: "outline" }),
        "max-w-full gap-1.5 rounded-full py-0.5 text-start leading-5",
        tones[tone],
      )}
    >
      {Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
      <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{props.children}</span>
    </span>
  );
}
