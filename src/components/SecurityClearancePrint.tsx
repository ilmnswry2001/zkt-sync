import { useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Printer, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { displayLocale, ui } from "@/lib/ui-language";
import type { ClearanceEntityType, ClearanceKind } from "@/lib/credentials-domain";

export type PrintableClearance = {
  id: string;
  clearance_no: string;
  entity_type: ClearanceEntityType;
  clearance_kind: ClearanceKind;
  status: string;
  issued_at: string;
  expires_at: string;
  verification_token: string;
  holder_name: string;
  identifier: string;
  secondary_label?: string | null;
  department?: string | null;
  notes?: string | null;
};

const entityLabels: Record<ClearanceEntityType, string> = {
  employee: "موظف / كادر بشري",
  vehicle: "مركبة",
  machinery: "آلية / معدة",
};

export function printCredentialHtml(title: string, html: string) {
  const win = window.open("about:blank", "_blank", "width=1000,height=780");
  if (!win) return false;
  win.opener = null;
  win.document.write(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${title.replace(/</g, "&lt;")}</title>
<style>
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; padding: 18px; font-family: "Cairo", "Segoe UI", Tahoma, Arial, sans-serif; background: #fff; color: #17202a; }
  @page { size: A4 portrait; margin: 10mm; }
</style>
</head>
<body>${html}</body>
</html>`);
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 450);
  return true;
}

export function SecurityClearancePrint({
  clearance,
  companyName = "EMAD_tc",
}: {
  clearance: PrintableClearance;
  companyName?: string;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const verifyUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/verify/${clearance.verification_token}`
      : `/verify/${clearance.verification_token}`;

  const isTemp = clearance.clearance_kind === "temporary";
  const accentHex = isTemp ? "#b45309" : "#0f766e";
  const tintHex = isTemp ? "#fffbeb" : "#f0fdfa";
  const borderHex = isTemp ? "#f59e0b" : "#14b8a6";

  const handlePrint = () => {
    if (!sheetRef.current) return;
    printCredentialHtml(`تصريح أمني — ${clearance.clearance_no}`, sheetRef.current.outerHTML);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-primary" />
          {ui("معاينة وثيقة التصريح الأمني الرسمية")}
        </span>
        <Button onClick={handlePrint} className="gap-2">
          <Printer className="h-4 w-4" />
          {ui("طباعة التصريح")}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-muted/20 p-3">
        <div
          ref={sheetRef}
          dir="rtl"
          style={{
            background: "#ffffff",
            color: "#17202a",
            border: "1.5px solid #cbd5e1",
            borderRadius: "14px",
            overflow: "hidden",
            maxWidth: "740px",
            margin: "0 auto",
            fontFamily: '"Cairo", "Segoe UI", Tahoma, Arial, sans-serif',
          }}
        >
          {/* Header */}
          <div
            style={{
              background: "#161d24",
              color: "#ffffff",
              padding: "20px 24px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "16px",
              borderBottom: `4px solid ${borderHex}`,
            }}
          >
            <div>
              <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700 }}>
                {companyName} · {ui("قسم التصاريح الأمنية والدخول")}
              </div>
              <h2 style={{ margin: "4px 0 0", fontSize: "22px", fontWeight: 800 }}>
                {ui("وثيقة تصريح أمني للدخول")}
              </h2>
            </div>
            <div
              style={{
                background: tintHex,
                color: accentHex,
                border: `1.5px solid ${borderHex}`,
                borderRadius: "10px",
                padding: "8px 14px",
                textAlign: "center",
                minWidth: "150px",
              }}
            >
              <div style={{ fontSize: "10px", fontWeight: 700 }}>{ui("نوع التصريح")}</div>
              <div style={{ fontSize: "15px", fontWeight: 800, marginTop: "2px" }}>
                {isTemp ? ui("تصريح مؤقت") : ui("تصريح 6 أشهر")}
              </div>
            </div>
          </div>

          {/* Identification Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              background: "#f8fafc",
              borderBottom: "1px solid #e2e8f0",
            }}
          >
            {[
              ["رقم التصريح", clearance.clearance_no],
              ["الفئة", entityLabels[clearance.entity_type]],
              ["تاريخ الإصدار", clearance.issued_at],
              ["تاريخ الانتهاء", clearance.expires_at],
            ].map(([label, val], idx) => (
              <div
                key={label}
                style={{
                  padding: "12px 16px",
                  borderLeft: idx < 3 ? "1px solid #e2e8f0" : "none",
                }}
              >
                <div style={{ fontSize: "10px", color: "#64748b", fontWeight: 700 }}>
                  {ui(label)}
                </div>
                <div
                  style={{
                    fontSize: "13px",
                    fontWeight: 800,
                    marginTop: "3px",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {val}
                </div>
              </div>
            ))}
          </div>

          {/* Main Details + QR */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "24px",
              padding: "22px 24px",
              alignItems: "center",
            }}
          >
            <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
              <div>
                <div style={{ fontSize: "11px", color: "#64748b" }}>
                  {clearance.entity_type === "employee" ? ui("الاسم الكامل") : ui("اسم المركبة / الآلية")}
                </div>
                <div style={{ fontSize: "16px", fontWeight: 800, marginTop: "3px" }}>
                  {clearance.holder_name}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "11px", color: "#64748b" }}>
                  {clearance.entity_type === "employee" ? ui("الرقم الوظيفي") : ui("رقم اللوحة / الكود")}
                </div>
                <div
                  style={{
                    fontSize: "15px",
                    fontWeight: 700,
                    marginTop: "3px",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {clearance.identifier}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "11px", color: "#64748b" }}>
                  {clearance.entity_type === "employee" ? ui("الصفة الوظيفية") : ui("التصنيف / الفئة")}
                </div>
                <div style={{ fontSize: "14px", fontWeight: 700, marginTop: "3px" }}>
                  {clearance.secondary_label || "—"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "11px", color: "#64748b" }}>{ui("القسم / الجهة")}</div>
                <div style={{ fontSize: "14px", fontWeight: 700, marginTop: "3px" }}>
                  {clearance.department || "—"}
                </div>
              </div>
            </div>

            <div
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "12px",
                padding: "12px",
                textAlign: "center",
                background: "#fff",
                flexShrink: 0,
              }}
            >
              <QRCodeSVG value={verifyUrl} size={112} level="M" />
              <div style={{ fontSize: "10px", color: "#475569", marginTop: "6px", fontWeight: 700 }}>
                {ui("امسح للتحقق الفوري")}
              </div>
            </div>
          </div>

          {clearance.notes && (
            <div
              style={{
                margin: "0 24px 18px",
                padding: "10px 14px",
                borderRadius: "8px",
                background: tintHex,
                borderRight: `3px solid ${borderHex}`,
                fontSize: "12px",
              }}
            >
              <strong>{ui("ملاحظات أمنية: ")}</strong>
              {clearance.notes}
            </div>
          )}

          {/* Footer / Signatures */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              padding: "16px 24px 20px",
              borderTop: "1px dashed #cbd5e1",
              background: "#f8fafc",
              fontSize: "11px",
              color: "#475569",
            }}
          >
            <div>
              <div>{ui("• يُبرز هذا التصريح عند البوابات الأمنية عند الطلب.")}</div>
              <div>{ui("• يُلغى التصريح فوراً عند انتهاء الصلاحية أو انتهاء الخدمة.")}</div>
            </div>
            <div style={{ textAlign: "center", minWidth: "170px" }}>
              <div style={{ fontWeight: 700, color: "#1e293b" }}>{ui("توقيع وختم الإدارة المخولة")}</div>
              <div
                style={{
                  marginTop: "24px",
                  borderTop: "1px solid #94a3b8",
                  paddingTop: "4px",
                  fontSize: "10px",
                }}
              >
                {new Date().toLocaleDateString(displayLocale())}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
