import { ui, language, direction } from "./ui-language";
import operationalPrintCss from "./operational-print.css?inline";

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character] ??
      character,
  );
}

export function printReport(title: string, body: string) {
  const printWindow = window.open("about:blank", "_blank", "width=1100,height=800");
  if (!printWindow) return false;
  printWindow.opener = null;
  const computed = getComputedStyle(document.documentElement);
  const reportTokens = ["paper", "ink", "muted", "accent", "line", "tint"]
    .map((token) => `--report-${token}:${computed.getPropertyValue(`--report-${token}`)};`).join("");
  printWindow.document
    .write(`<!doctype html><html lang="${language()}" dir="${direction()}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><title>${escapeHtml(title)}</title><style>
    *{box-sizing:border-box}body{font-family:Arial,"Tahoma",sans-serif;color:#17202a;padding:28px;line-height:1.55;background:#fff}h1{font-size:24px;margin:0 0 6px;color:#0f766e}h2{font-size:21px;margin:0 0 4px;color:#064e3b}p{margin:4px 0;color:#475569}.meta{display:flex;gap:32px;margin:14px 0 20px;padding:12px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:6px}.meta b{color:#0f766e}table{width:100%;border-collapse:collapse;margin:8px 0 18px;font-size:13px}th{background:#0f766e;color:white;font-weight:700}th,td{border:1px solid #cbd5e1;padding:8px;text-align:start;vertical-align:top}tr:nth-child(even){background:#f8fafc}.total{font-weight:700;background:#ccfbf1!important}.note{border-right:4px solid #10b7a0;background:#f1f7fa;padding:12px 14px;margin-top:14px;border-radius:8px}.plan-sheet{break-inside:avoid;page-break-inside:avoid;margin-bottom:26px;border:1px solid #d4dcd7;border-radius:6px;overflow:hidden}.plan-sheet:not(:first-child){page-break-before:always}.plan-header{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;padding:22px 24px;background:#fff;color:#14241f;border-bottom:3px solid #0f766e}.plan-header h2{margin-top:6px;color:#14241f;font-size:22px}.plan-header p{font-size:13px;color:#5b6b66}.eyebrow{font-size:10px;font-weight:700;color:#0f766e;letter-spacing:.14em}.status{white-space:nowrap;background:#ecf8f4;color:#0f766e;border:1px solid #b7e4d8;border-radius:4px;padding:6px 10px;font-size:11px;font-weight:700}.meta-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:0;padding:0;background:#f7f8f7;border-bottom:1px solid #e4ebe7}.meta-grid div{border:0;border-left:1px solid #e4ebe7;border-radius:0;padding:12px 14px;background:transparent}.meta-grid span{display:block;color:#6b7a74;font-size:10px}.meta-grid strong{display:block;margin-top:4px;font-size:13px;color:#14241f}.plan-table{margin:16px 18px 8px;width:calc(100% - 36px)}.plan-table th,.plan-table td{padding:10px 11px}.plan-table th{background:#0f766e}.plan-table td.num{text-align:center;font-weight:700;font-variant-numeric:tabular-nums}.plan-sub{margin-top:4px;color:#6b7a74;font-size:10px}.name-chip{display:inline-block;border:1px solid;border-radius:999px;padding:4px 9px;margin:2px;font-size:11px;background:#fff}.plan-sheet>.note{margin:10px 18px}.plan-footer{display:flex;justify-content:space-between;border-top:1px solid #e4ebe7;padding:12px 18px;color:#6b7a74;font-size:10px}@media print{body{padding:0}@page{size:A4 portrait;margin:12mm}.no-print{display:none}.plan-sheet{box-shadow:none}.plan-header{print-color-adjust:exact;-webkit-print-color-adjust:exact}.meta-grid,.plan-table th,.name-chip{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
    .plan-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:18px 20px}.plan-item{break-inside:avoid;border:1px solid #dbe7e9;border-radius:13px;padding:14px;background:linear-gradient(145deg,#fff,#f8fbfc);border-top:3px solid var(--item-color)}.plan-item-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.plan-label{display:block;font-size:9px;color:#71868d;font-weight:700}.plan-specialty{display:block;margin-top:3px;font-size:15px;color:#153b4b}.plan-count{display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid #dbe7e9;border-radius:9px;background:#f2f7f8}.plan-count span,.plan-progress-label span{font-size:9px;color:#68808a}.plan-count b{font-size:18px;color:#183d53}.plan-progress-label{display:flex;justify-content:space-between;margin:13px 0 5px;font-size:10px}.plan-progress-label b{color:#087d78}.plan-progress{height:7px;background:#e8eff0;border-radius:10px;overflow:hidden}.plan-progress i{display:block;height:100%;background:linear-gradient(90deg,#10b981,#0b8f83);border-radius:10px}.plan-staff{margin-top:13px;padding:10px;border:1px dashed #cbdadb;border-radius:10px;background:#fff}.plan-staff-title{display:flex;justify-content:space-between;margin-bottom:7px;font-size:10px;font-weight:700;color:#294b58}.plan-staff-title b{padding:3px 7px;border-radius:999px;background:#e7f4f1;color:#087d78}.name-chip{display:inline-block;border:1px solid var(--item-color);border-radius:999px;padding:4px 9px;margin:2px;font-size:10px;background:#fff;color:#264653}.plan-empty{color:#83969c;font-size:10px}.plan-item-note{margin-top:9px;color:#617880;font-size:10px}.plan-summary{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;padding:0 20px 16px}.plan-summary div{padding:10px 12px;border:1px solid #dbe7e9;border-radius:10px;background:#f6f9fa}.plan-summary span{display:block;color:#71868d;font-size:9px}.plan-summary b{display:block;margin-top:3px;color:#183d53;font-size:15px}.plan-sheet>.note{margin:0 20px 16px}.note p{margin:4px 0 0;font-size:11px}
    @media print{.plan-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.plan-item,.plan-summary div,.plan-header,.meta-grid{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  </style><style>:root{${reportTokens}}${operationalPrintCss}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`);
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => printWindow.print(), 500);
  return true;
}

export { escapeHtml };
