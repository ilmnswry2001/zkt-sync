import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { verifyPublicCredential, type PublicCredentialResult } from "@/lib/credentials.functions";
import { direction, language, ui } from "@/lib/ui-language";

export const Route = createFileRoute("/verify/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: ui("التحقق من صحة الهوية والتصريح") },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: VerifyCredentialPage,
});

const reasonMessages: Record<PublicCredentialResult["reason_code"], string> = {
  valid: "الوثيقة صحيحة ومعتمدة وسارية المفعول.",
  expired: "انتهت صلاحية هذه الوثيقة.",
  revoked: "تم إلغاء هذه الوثيقة من قبل الإدارة.",
  replaced: "تم استبدال هذه الهوية بنسخة أحدث ولا يُعمل بها.",
  superseded: "تمت ترقية أو استبدال هذا التصريح بتصريح أحدث.",
  clearance_expired: "التصريح الأمني المرتبط بهذه الهوية منتهي الصلاحية.",
  clearance_revoked: "التصريح الأمني المرتبط بهذه الهوية ملغى.",
  not_found: "لم يتم العثور على سجل مطابق — قد تكون الوثيقة غير صحيحة أو مزيفة.",
};

function VerifyCredentialPage() {
  const { token } = Route.useParams();
  const verifyFn = useServerFn(verifyPublicCredential);

  const query = useQuery({
    queryKey: ["public-verify-credential", token],
    queryFn: () => verifyFn({ data: { token } }),
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const data = query.data;
  const dir = direction();

  return (
    <main
      dir={dir}
      lang={language()}
      className="flex min-h-screen flex-col items-center justify-center bg-background p-4 sm:p-6"
    >
      <div className="w-full max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm font-bold text-foreground">
            <ShieldCheck className="h-5 w-5 text-primary" />
            {ui("بوابة التحقق الإلكتروني")}
          </span>
          <LanguageSwitch />
        </div>

        {query.isPending ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              {ui("جارٍ التحقق من صحة الوثيقة…")}
            </CardContent>
          </Card>
        ) : query.isError ? (
          <Card role="alert" className="border-destructive/40">
            <CardContent className="space-y-4 p-6 text-center">
              <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
              <p className="text-sm font-semibold text-destructive">
                {ui("تعذر الاتصال بخدمة التحقق")}
              </p>
              <Button variant="outline" onClick={() => void query.refetch()} className="gap-2">
                <RefreshCw className="h-4 w-4" />
                {ui("إعادة المحاولة")}
              </Button>
            </CardContent>
          </Card>
        ) : !data || !data.found ? (
          <Card role="alert" className="overflow-hidden border-red-500/40 shadow-md">
            <div className="bg-red-600 p-5 text-center text-white">
              <XCircle className="mx-auto h-12 w-12" />
              <h1 className="mt-2 text-xl font-extrabold">{ui("تحقق مرفوض / غير موجود")}</h1>
              <p className="mt-1 text-xs opacity-90">{ui(reasonMessages.not_found)}</p>
            </div>
          </Card>
        ) : (
          <Card
            className={`overflow-hidden shadow-lg ${
              data.is_valid ? "border-emerald-500/40" : "border-red-500/40"
            }`}
          >
            <div
              className={`p-5 text-center text-white ${
                data.is_valid ? "bg-emerald-600" : "bg-red-600"
              }`}
            >
              {data.is_valid ? (
                <CheckCircle2 className="mx-auto h-12 w-12" />
              ) : (
                <ShieldAlert className="mx-auto h-12 w-12" />
              )}
              <h1 className="mt-2 text-xl font-extrabold">
                {data.is_valid
                  ? data.credential_kind === "employee_id"
                    ? ui("هوية موثقة وسارية")
                    : ui("تصريح أمني سارٍ ومعتمد")
                  : ui("وثيقة غير صالحة للدخول")}
              </h1>
              <p className="mt-1 text-xs opacity-95">{ui(reasonMessages[data.reason_code])}</p>
            </div>

            <CardHeader className="border-b bg-muted/20 pb-3">
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  {data.credential_kind === "employee_id" ? (
                    <BadgeCheck className="h-5 w-5 text-primary" />
                  ) : (
                    <ShieldCheck className="h-5 w-5 text-primary" />
                  )}
                  {data.credential_kind === "employee_id"
                    ? ui("بيانات الهوية الوظيفية")
                    : ui("بيانات التصريح الأمني")}
                </span>
                <Badge variant="outline" className="tabular-nums">
                  {data.card_no || data.clearance_no}
                </Badge>
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-4 p-5">
              {data.photo_url && (
                <div className="flex justify-center">
                  <img
                    src={data.photo_url}
                    alt={data.holder_name ?? ""}
                    className="h-24 w-24 rounded-full border-4 border-primary/20 object-cover shadow-sm"
                  />
                </div>
              )}

              <dl className="grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
                {[
                  [
                    data.entity_type === "vehicle" || data.entity_type === "machinery"
                      ? "المركبة / الآلية"
                      : "الاسم الكامل",
                    data.holder_name,
                  ],
                  [
                    data.entity_type === "vehicle" || data.entity_type === "machinery"
                      ? "رقم اللوحة / الكود"
                      : "الرقم الوظيفي",
                    data.identifier,
                  ],
                  ["الصفة / الفئة", data.position],
                  ["القسم", data.department],
                  ["الشركة", data.company_name],
                  ["رقم التصريح الأمني", data.clearance_no],
                  [
                    "نوع التصريح",
                    data.clearance_kind === "temporary"
                      ? ui("تصريح مؤقت")
                      : data.clearance_kind === "six_months"
                        ? ui("تصريح 6 أشهر")
                        : null,
                  ],
                  ["تاريخ الإصدار", data.issued_at],
                  ["تاريخ الانتهاء", data.expires_at],
                ]
                  .filter(([, val]) => !!val)
                  .map(([label, val]) => (
                    <div key={String(label)} className="rounded-xl border bg-muted/25 p-2.5">
                      <dt className="text-[11px] font-semibold text-muted-foreground">
                        {ui(String(label))}
                      </dt>
                      <dd className="mt-0.5 font-bold tabular-nums">{val}</dd>
                    </div>
                  ))}
              </dl>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
