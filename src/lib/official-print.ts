import {toast} from "sonner";
export const css = `
.letter-paper{direction:rtl;text-align:right;background:#fff;color:#162b3d;font:14px/1.85 Cairo,Tahoma,sans-serif;padding:5%;overflow-wrap:anywhere}
.letter-paper *{box-sizing:border-box}
.letter-paper header,.letter-paper footer,.letter-paper .amount{display:flex;align-items:center;justify-content:space-between;gap:12px;break-inside:avoid}
.letter-paper header{border-top:5px solid #12334b;border-bottom:2px solid #167268;padding:12px 0}
.letter-paper header strong{font-size:19px;display:block}
.letter-paper img{width:80px;max-height:60px;object-fit:contain}
.letter-paper h2{margin:22px auto 8px;text-align:center;font-size:19px;font-weight:800}
.letter-paper h3{text-align:center;color:#116059;margin:0 0 18px}
.letter-paper p{white-space:pre-wrap;margin:14px 0;orphans:3;widows:3}
.letter-paper .signatures{break-inside:avoid}.letter-paper tbody tr:last-child{break-after:avoid}.letter-paper table{width:100%;border-collapse:collapse;font:inherit;font-size:12px;line-height:1.45;margin:15px 0 0}
.letter-paper th,.letter-paper td{padding:5px;border:1px solid #bfced5;text-align:right;vertical-align:middle}
.letter-paper th{background:#15394e;color:white}.letter-paper tr:nth-child(even){background:#f3f7f9}
.letter-paper tr,.letter-paper .sign{break-inside:avoid}
.letter-paper thead{display:table-header-group}
.letter-paper .amount{background:#e3f3ef;color:#10493e;padding:12px;border-bottom:2px solid #18786b}
.letter-paper .sign{display:inline-block;vertical-align:top;width:32%;padding:10px;margin:22px 0 6px;text-align:center;border-top:1px solid #9db6b9;font-size:12px}
.letter-paper footer{border-top:1px solid #93adb4;margin-top:22px;padding-top:10px;font-size:11px}
.letter-paper aside{color:#8e4c10;background:#fff4d8;text-align:center;font-weight:bold}
@media screen and (max-width:600px){.letter-paper{font-size:12px}.letter-paper header,.letter-paper .amount{flex-wrap:wrap}.letter-paper .sign{width:100%}.letter-paper table{font-size:11px}.letter-paper td,.letter-paper th{padding:3px}.letter-paper img{width:55px}}
`;
export function printPaper(node: HTMLElement, landscape = false) {
  const win = window.open("", "_blank");
  if (!win) return toast.error("اسمح بفتح نافذة الطباعة");
  win.opener = null;
  const doc = win.document;
  doc.dir = "rtl";
  doc.documentElement.lang = "ar";
  doc.title = "سجل الكتب والمستحقات";
  const style = doc.createElement("style");
  style.textContent =
    css +
    "@page{size:A4 " +
    (landscape ? "landscape" : "portrait") +
    ";margin:14mm 12mm 18mm;@bottom-center{content:counter(page) ' / ' counter(pages)}} body{margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.letter-paper{padding:0}";
  doc.head.append(style);
  doc.body.append(node.cloneNode(true));
  Promise.all(Array.from(doc.images, (i) => i.decode().catch(() => null))).then(() => win.print());
}