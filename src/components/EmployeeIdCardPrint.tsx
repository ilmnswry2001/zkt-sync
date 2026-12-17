import { useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import { BadgeCheck, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { printCredentialHtml } from "@/components/SecurityClearancePrint";
import { ui } from "@/lib/ui-language";

export type PrintableIdCard = {
  id: string;
  card_no: string;
  company_name: string;
  company_slogan: string;
  full_name_snapshot: string;
  employee_no_snapshot: string;
  position_snapshot: string | null;
  department_snapshot: string | null;
  phone_snapshot: string | null;
  clearance_no: string | null;
  issued_at: string;
  expires_at: string;
  verification_token: string;
  photo_url?: string | null;
};

export function EmployeeIdCardPrint({
  card,
  showPrintButton = true,
}: {
  card: PrintableIdCard;
  showPrintButton?: boolean;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const verifyUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/verify/${card.verification_token}`
      : `/verify/${card.verification_token}`;

  const initials = card.full_name_snapshot
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join(" ");

  const handlePrint = () => {
    if (!sheetRef.current) return;
    printCredentialHtml(`هوية موظف — ${card.card_no}`, sheetRef.current.outerHTML);
  };

  const cardShellStyle: React.CSSProperties = {
    width: "296px",
    height: "468px",
    borderRadius: "20px",
    overflow: "hidden",
    background: "#ffffff",
    color: "#1e2329",
    border: "1px solid #d8dee6",
    boxShadow: "0 14px 34px -12px rgba(15, 23, 42, 0.28)",
    position: "relative",
    display: "flex",
    flexDirection: "column",
    fontFamily: '"Cairo", "Segoe UI", Tahoma, Arial, sans-serif',
    flexShrink: 0,
  };

  return (
    <div className="space-y-4">
      {showPrintButton && (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <BadgeCheck className="h-4 w-4 text-primary" />
            {ui("معاينة الهوية الوظيفية (الوجه الأمامي والخلفي)")}
          </span>
          <Button onClick={handlePrint} className="gap-2">
            <Printer className="h-4 w-4" />
            {ui("طباعة الهوية")}
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border bg-muted/25 p-4">
        <div
          ref={sheetRef}
          dir="rtl"
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "28px",
            alignItems: "center",
          }}
        >
          {/* FRONT CARD */}
          <div style={cardShellStyle}>
            {/* Amber side background */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "linear-gradient(180deg, #e89224 0%, #f59e0b 65%, #e89224 100%)",
                zIndex: 0,
              }}
            />

            {/* Dark charcoal curved top header */}
            <div
              style={{
                position: "relative",
                zIndex: 2,
                background: "#1e2329",
                color: "#ffffff",
                padding: "20px 18px 34px",
                textAlign: "center",
                borderBottomLeftRadius: "50% 26px",
                borderBottomRightRadius: "50% 26px",
              }}
            >
              <div
                style={{
                  fontSize: "17px",
                  fontWeight: 900,
                  letterSpacing: "0.02em",
                  lineHeight: 1.2,
                }}
              >
                {card.company_name}
              </div>
              <div
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  color: "#f59e0b",
                  marginTop: "4px",
                }}
              >
                {card.company_slogan}
              </div>
            </div>

            {/* White curved lower body */}
            <div
              style={{
                position: "relative",
                zIndex: 1,
                flex: 1,
                marginTop: "24px",
                marginInline: "10px",
                background: "#ffffff",
                borderTopLeftRadius: "135px 76px",
                borderTopRightRadius: "135px 76px",
                borderTop: "4px solid #ffffff",
                boxShadow: "0 -3px 0 0 #ea580c",
                padding: "54px 18px 16px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              {/* Circular Photo Ring */}
              <div
                style={{
                  position: "absolute",
                  top: "-50px",
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: "96px",
                  height: "96px",
                  borderRadius: "999px",
                  background: "#e2e8f0",
                  border: "4px solid #ffffff",
                  boxShadow: "0 0 0 3px #ea580c, 0 6px 14px rgba(0,0,0,0.18)",
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {card.photo_url ? (
                  <img
                    src={card.photo_url}
                    alt={card.full_name_snapshot}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <span style={{ fontSize: "24px", fontWeight: 800, color: "#334155" }}>
                    {initials}
                  </span>
                )}
              </div>

              {/* Name & Position */}
              <div style={{ textAlign: "center", width: "100%" }}>
                <div
                  style={{
                    fontSize: "17px",
                    fontWeight: 900,
                    color: "#1e2329",
                    lineHeight: 1.3,
                  }}
                >
                  {card.full_name_snapshot}
                </div>
                <div
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    color: "#d97706",
                    marginTop: "2px",
                  }}
                >
                  {card.position_snapshot || ui("موظف")}
                </div>
              </div>

              {/* Structured Details */}
              <div
                style={{
                  width: "100%",
                  marginTop: "14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  fontSize: "11px",
                }}
              >
                {[
                  ["الرقم الوظيفي", card.employee_no_snapshot],
                  ["رقم التصريح", card.clearance_no || "غير مرتبط"],
                  ["القسم", card.department_snapshot || "—"],
                  ["رقم الهاتف", card.phone_snapshot || "—"],
                  ["تاريخ الإصدار", card.issued_at],
                  ["تاريخ الانتهاء", card.expires_at],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                      borderBottom: "1px dashed #e2e8f0",
                      paddingBottom: "3px",
                    }}
                  >
                    <span style={{ color: "#64748b", fontWeight: 700 }}>{ui(label)}</span>
                    <span
                      style={{
                        color: "#0f172a",
                        fontWeight: 800,
                        fontVariantNumeric: "tabular-nums",
                        textAlign: "left",
                      }}
                    >
                      {val}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* BACK CARD */}
          <div style={cardShellStyle}>
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "linear-gradient(180deg, #e89224 0%, #f59e0b 65%, #e89224 100%)",
                zIndex: 0,
              }}
            />

            {/* Dark Charcoal Curved Top Header */}
            <div
              style={{
                position: "relative",
                zIndex: 2,
                background: "#1e2329",
                color: "#ffffff",
                padding: "18px 18px 28px",
                textAlign: "center",
                borderBottomLeftRadius: "50% 24px",
                borderBottomRightRadius: "50% 24px",
              }}
            >
              <div style={{ fontSize: "13px", fontWeight: 800, letterSpacing: "0.02em" }}>
                {ui("الشروط والتعليمات")}
              </div>
              <p
                style={{
                  margin: "6px 0 0",
                  fontSize: "9.5px",
                  lineHeight: 1.5,
                  color: "#cbd5e1",
                }}
              >
                {ui("تُعد هذه البطاقة ملكاً للشركة ويجب إبرازها عند البوابات الأمنية. في حال الفقدان يرجى إبلاغ قسم الموارد البشرية فوراً.")}
              </p>
            </div>

            {/* Amber Band Dates */}
            <div
              style={{
                position: "relative",
                zIndex: 2,
                padding: "12px 20px 8px",
                textAlign: "center",
                color: "#ffffff",
                fontSize: "11px",
                fontWeight: 700,
                lineHeight: 1.7,
              }}
            >
              <div>
                {ui("رقم الهوية: ")}
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{card.card_no}</span>
              </div>
              <div>
                {ui("تاريخ الإصدار: ")}
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{card.issued_at}</span> ·{" "}
                {ui("الانتهاء: ")}
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{card.expires_at}</span>
              </div>
            </div>

            {/* White Curved Lower Section */}
            <div
              style={{
                position: "relative",
                zIndex: 1,
                flex: 1,
                marginTop: "6px",
                marginInline: "10px",
                background: "#ffffff",
                borderTopLeftRadius: "135px 62px",
                borderTopRightRadius: "135px 62px",
                borderTop: "4px solid #ffffff",
                boxShadow: "0 -3px 0 0 #ea580c",
                padding: "24px 18px 16px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: 800,
                    color: "#1e2329",
                    borderBottom: "1px solid #cbd5e1",
                    paddingBottom: "4px",
                    minWidth: "150px",
                  }}
                >
                  {ui("توقيع الإدارة المخولة")}
                </div>
                <div style={{ fontSize: "9.5px", color: "#64748b", marginTop: "3px" }}>
                  {ui("قسم الموارد البشرية والتصاريح")}
                </div>
              </div>

              {/* QR Code Verification */}
              <div
                style={{
                  border: "2px solid #1e2329",
                  borderRadius: "12px",
                  padding: "8px",
                  background: "#ffffff",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                }}
              >
                <QRCodeSVG value={verifyUrl} size={96} level="M" />
                <span
                  style={{
                    fontSize: "9px",
                    fontWeight: 800,
                    color: "#ea580c",
                    marginTop: "4px",
                  }}
                >
                  {ui("امسح للتحقق من الصحة")}
                </span>
              </div>

              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "14px", fontWeight: 900, color: "#1e2329" }}>
                  {card.company_name}
                </div>
                <div style={{ fontSize: "9.5px", fontWeight: 700, color: "#d97706" }}>
                  {card.company_slogan}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
