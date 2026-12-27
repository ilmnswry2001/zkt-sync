import { DocumentPrintPreview } from "@/components/DocumentPrintPreview";
import { readWorkspaceName } from "@/lib/workspace-name";
import { resolvePlanPresentation } from "@/lib/plan-presentation";
import {
  finalPlanReportMarkup,
  workshopReportMarkup,
  workshopSummaryMarkup,
} from "@/lib/operational-report-markup";
import { ui } from "@/lib/ui-language";
import reportStyles from "@/lib/operational-print.css?inline";
import sheetStyles from "./operations-sheet.css?inline";

type Plan = Parameters<typeof finalPlanReportMarkup>[0] & { site_id: string };
type Site = NonNullable<Parameters<typeof finalPlanReportMarkup>[1]> & { id: string };
export type WorkshopSheet = Parameters<typeof workshopReportMarkup>[0];
type Props = { onClose: () => void } & (
  { plans: Plan[]; sites: Site[] } | { workshops: WorkshopSheet[]; summary: boolean }
);

export function OperationalPreview(props: Props) {
  const company = readWorkspaceName();
  const planMode = "plans" in props;
  const pages = planMode
    ? props.plans.map((plan) => ({
        title: ui("خطة عمل الموقع"),
        date: plan.request_date,
        number: resolvePlanPresentation(plan).meta?.planNo,
        html: finalPlanReportMarkup(
          plan,
          props.sites.find((s) => s.id === plan.site_id),
        ),
      }))
    : props.workshops.map((sheet) => ({
        title: ui("الجرد اليومي للورش"),
        date: sheet.date,
        number: undefined,
        html: workshopReportMarkup(sheet),
      }));
  if (!pages.length) return null;
  if (!planMode && props.summary) {
    const date = props.workshops[0].date;
    pages.unshift({
      title: ui("ملخص جرد الورش"),
      date,
      number: undefined,
      html: workshopSummaryMarkup(
        date,
        props.workshops.flatMap((sheet) => sheet.lines),
      ),
    });
  }
  return (
    <DocumentPrintPreview
      title={ui(planMode ? "كشف خطط العمل" : "جرد الورش")}
      count={pages.length}
      onClose={props.onClose}
    >
      <style>{reportStyles + sheetStyles}</style>
      {pages.map((page, i) => (
        <article key={i} className="ops-paper">
          <div className="folio">
            <div className="letterhead">
              <div>
                <strong>{company}</strong>
                <h1>{page.title}</h1>
              </div>
              <img src="/icons/icon-192.png" width="56" height="56" alt="" />
              <div>
                <bdi>{page.date}</bdi>
                <br />
                <bdi>{page.number || (pages.length > 1 ? ui("مستند") + " " + (i + 1) + " / " + pages.length : "")}</bdi>
              </div>
            </div>
            <div className="ops-content" dangerouslySetInnerHTML={{ __html: page.html }} />
          </div>
        </article>
      ))}
    </DocumentPrintPreview>
  );
}
