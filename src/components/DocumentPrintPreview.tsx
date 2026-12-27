import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { direction, ui } from "@/lib/ui-language";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

// Isolate the printable pages from the dashboard, overlays and global print rules.
const frame = `<!doctype html><html><head><meta charset="utf-8"><style>
@page {size:A4 portrait;margin:12mm;@bottom-center{content:counter(page) " / " counter(pages);font:9pt Arial;color:#33485c}}
*{box-sizing:border-box}
body{margin:0;background:#e5edf2;color:#142e40;font:14px/1.6 Arial,sans-serif}
article{background:white;max-width:210mm;margin:12px auto;padding:12mm;overflow-wrap:anywhere}
article+article{break-before:page}
header,footer,tr{break-inside:avoid}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px;background:#12364e;color:white;border-bottom:5px solid #0d9488}
header div{min-width:0}
h1{font-size:22px;margin:0}
table{border-collapse:collapse;width:100%;table-layout:fixed;margin:16px 0}
th,td{border:1px solid #899eae;padding:9px;text-align:start;white-space:pre-wrap}
th{background:#edf4f7;color:#16374c}
footer{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid #8195a4;margin-top:24px;text-align:center}
footer div+div{border-inline-start:1px solid #8195a4}
footer strong{display:flex;align-items:center;justify-content:center;background:#dceef4;min-height:65px;padding:4px}
footer div{padding-bottom:65px}
@media screen and (max-width:600px){
 article{padding:10px;margin:6px auto}header{display:block;padding:10px}
 tr{display:grid;grid-template-columns:38% 62%}th,td{padding:6px}
 footer{grid-template-columns:repeat(2,minmax(0,1fr))}footer div{padding-bottom:24px}
}
@media print{body{background:white;print-color-adjust:exact;-webkit-print-color-adjust:exact}article{margin:0;padding:0;max-width:none}}
.hr th{width:29%}.hr td{white-space:pre-wrap}
.hr header{border-radius:6px 6px 0 0}
.hr .sign{display:flex;flex-wrap:wrap;border:1px solid #8195a4;margin-top:22px;break-inside:avoid}
.hr .sign div{flex:1 1 125px;min-width:0;text-align:center;padding:8px 4px 66px;border:1px solid #cbd5e1}
.hr small{display:block;color:#466074;margin:10px 0}
.hr .roster th{width:auto}.roster thead{display:table-header-group}
@media screen and (max-width:600px){.hr th{width:auto}.roster thead{display:none}.roster tr{display:block;margin-bottom:10px}.roster td{display:block}.roster td:before{content:attr(data-label) " · ";font-weight:bold}}

.official{color:#111827;font:17px/1.65 Arial,sans-serif}
.official section{border:2px solid #172639;padding:5mm;min-height:266mm;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.official header{display:grid;grid-template-columns:1fr auto 1fr;background:white;color:#142438;border:0;border-bottom:3px double #1e364d;padding:0 0 14px}
.official header div:last-child{text-align:end;font-weight:bold}
.official header span{display:block;font-size:14px;font-weight:400}
.official h1{text-align:center;margin:22px 0 18px;font-size:23px;break-after:avoid}
.official th,.official td{border:1px solid #8994a1;padding:10px 14px;font-size:18px}
.official th{width:30%;background:#f3f4f6;color:#111827}
.official .detail td{height:38mm;vertical-align:top}
.official small{font-size:12px;color:#485668}
.endorsements{break-inside:avoid}
.signatures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:26px 36px;margin:30px 0 12px}
.signatures div:only-child{grid-column:2}
.signatures strong{display:block;text-align:center;margin-bottom:32px}
.signatures span{display:block;font-size:14px;padding:3px 0}
.signatures span:first-of-type{border-bottom:1px dotted #334155}
.official .grid-report th,.official .grid-report td{width:auto;font-size:13px;padding:5px;text-align:center}
.official .grid-report th:first-child{width:26%}
@media screen and (max-width:600px){
.official{font-size:14px}.official section{padding:9px;min-height:0}.official header{gap:5px}.official header img{width:36px;height:36px}.official header span{font-size:11px}
.official h1{font-size:18px}.official th,.official td{width:auto;font-size:14px;padding:5px}.signatures{gap:15px}
.official .grid-report tr{display:block;margin-bottom:10px}.official .grid-report thead{display:none}.official .grid-report td{display:block}.grid-report td:before{content:attr(data-label) " · ";font-weight:bold}}
</style></head><body></body></html>`;

export function DocumentPrintPreview({ title, count, onClose, children, options }: {
  title: string;
  count: number;
  onClose: () => void;
  children: ReactNode;
  options?: ReactNode;
}) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent dir={direction()} className="w-[96vw] min-w-0 grid-cols-1 max-w-4xl p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-8">
          <div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{ui("عدد المستندات")} · {count} — A4</DialogDescription>
          </div>
          <Button disabled={!body} onClick={() => body?.ownerDocument.defaultView?.print()}>
            {ui("طباعة / حفظ PDF")}
          </Button>
        </div>
        {options}
        <iframe title={title} srcDoc={frame} className="h-[65dvh] min-w-0 w-full rounded-lg border"
          onLoad={event => {
            const doc = event.currentTarget.contentDocument;
            if (!doc) return;
            doc.documentElement.dir = direction();
            doc.documentElement.lang = direction() === "rtl" ? "ar" : "en";
            setBody(doc.body);
          }} />
        {body && createPortal(children, body)}
      </DialogContent>
    </Dialog>
  );
}
