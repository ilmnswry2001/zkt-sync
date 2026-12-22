import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { printReport } from "@/lib/report-print";
export function Scan() {
  const [pages, set] = useState<{ src: string; angle: number }[]>([]);
  const [busy, loading] = useState(false);
  const [bw, mono] = useState(false);
  const filter = bw ? "grayscale(1) contrast(1.35)" : "none";
  async function scan(files: File[]) {
    loading(true);
    try {
      if (files.length + pages.length > 20) throw Error();
      for (const f of files) {
        if (!["image/jpeg", "image/png"].includes(f.type) || f.size > 20 * 1024 * 1024)
          throw Error();
        const bitmap = await createImageBitmap(f);
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.round(bitmap.width * ratio);
        canvas.height = Math.round(bitmap.height * ratio);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const src = canvas.toDataURL("image/jpeg", 0.88);
        set((a) => [...a, { src, angle: 0 }]);
      }
    } catch {
      toast.error("تعذرت قراءة صورة. الحد ٢٠ صفحة بصيغة JPG أو PNG وحتى ٢٠ ميغابايت للصورة.");
    } finally {
      loading(false);
    }
  }
  function pdf() {
    const html = pages
      .map(
        ({ src, angle }) =>
          '<section style="display:grid;place-items:center;height:270mm;break-after:page;overflow:hidden"><img style="object-fit:contain;width:' +
          (angle % 180 ? 265 : 185) +
          "mm;height:" +
          (angle % 180 ? 185 : 265) +
          "mm;filter:" +
          filter +
          ";transform:rotate(" +
          angle +
          'deg)" src="' +
          src +
          '"></section>',
      )
      .join("");
    if (
      !printReport(
        "مسح المستندات",
        "<style>@page{size:A4 portrait;margin:10mm}body{padding:0;margin:0}section:last-child{break-after:auto!important}</style>" +
          html,
      )
    )
      toast.error("اسمح بنافذة الطباعة");
  }
  return (
    <details>
      <summary className="cursor-pointer">سكنر المستندات · PDF</summary>
      <div className="flex flex-wrap gap-3 py-3">
        <label>
          التقاط صورة{" "}
          <input
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            disabled={busy}
            onChange={(e) => {
              void scan(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
        <label>
          اختيار صور{" "}
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png"
            disabled={busy}
            onChange={(e) => {
              void scan(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
        <label>
          <input type="checkbox" checked={bw} onChange={(e) => mono(e.target.checked)} /> أبيض وأسود
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        {pages.map(({ src, angle }, i) => (
          <div key={i}>
            <img
              alt={"صفحة " + (i + 1)}
              src={src}
              className="size-36 object-contain"
              style={{ filter, transform: "rotate(" + angle + "deg)" }}
            />
            <Button
              variant="ghost"
              onClick={() =>
                set(pages.map((p, j) => (j === i ? { ...p, angle: (angle + 90) % 360 } : p)))
              }
            >
              تدوير
            </Button>
            <Button variant="ghost" onClick={() => set(pages.filter((_, j) => i !== j))}>
              إزالة
            </Button>
          </div>
        ))}
      </div>
      <Button disabled={!pages.length || busy} onClick={pdf}>
        طباعة / حفظ PDF
      </Button>
      <p>اختر حفظ بصيغة PDF ثم ارفع الملف إلى الحافظة المطلوبة.</p>
    </details>
  );
}
