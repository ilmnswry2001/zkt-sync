import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, UserRoundCheck, ArrowLeft, Settings2, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { stamp } from "@/lib/official-letters";
import { toast } from "sonner";

const kinds = {
  department: "مراجع قسم",
  director: "مراجع الإدارة النهائية",
  hr_head: "مدير الموارد البشرية",
  all: "اعتماد جميع المراحل",
  creator: "حساب إداري لإنشاء الكتب",
};
type Kind = keyof typeof kinds;
type PickRow = {
  id: string;
  name: string;
  email?: string;
  manager?: string;
  hr?: boolean;
  enabled?: boolean;
};
type Rule = PickRow & { kind: Kind; department?: string };
type Config = {
  rules: Rule[];
  count: number;
  history?: {
    actor: string;
    name: string;
    reason: string;
    kind: Kind;
    operation: string;
    at: string;
  }[];
};
async function request<T>(action: string, params: object): Promise<T> {
  const { data, error } = await (supabase as any).rpc("letter_routing", {
    p: { action, ...params },
  });
  if (error)
    throw Error(
      error.code === "23505"
        ? "التفويض مكرر أو يوجد مدير موارد بشرية محدد. اسحب التفويض السابق أولاً."
        : error.code === "42501"
          ? "إدارة السلسلة لمدير النظام فقط"
          : error.message,
    );
  return data;
}
function Picker({
  type,
  value,
  select,
  hr,
}: {
  type: "departments" | "accounts";
  value?: PickRow;
  select: (item?: PickRow) => void;
  hr?: boolean;
}) {
  const [term, set] = useState("");
  const q = useDebouncedValue(term.trim()),
    { user } = useAuth();
  const hits = useQuery({
    queryKey: ["letter-routing", user?.id, type, q],
    queryFn: () => request<PickRow[]>(type, { q }),
    enabled: !!q && !value,
    retry: false,
  });
  return (
    <div className="min-w-0 space-y-2">
      <span className="text-sm font-semibold">{type === "accounts" ? "الحساب" : "القسم"}</span>
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 p-2 text-sm">
          <div className="break-words">
            {value.name}
            <small className="block">{value.email || value.manager}</small>
          </div>
          <Button variant="ghost" size="sm" onClick={() => select()}>
            تغيير
          </Button>
        </div>
      ) : (
        <>
          <Input
            value={term}
            onChange={(e) => set(e.target.value)}
            placeholder={type === "accounts" ? "ابحث باسم الحساب أو البريد" : "ابحث باسم القسم"}
          />
          {q && (
            <div className="max-h-52 divide-y overflow-auto rounded-xl border text-sm">
              {hits.error ? (
                <p role="alert">{hits.error.message}</p>
              ) : hits.isLoading ? (
                "جارٍ البحث…"
              ) : !hits.data?.length ? (
                "لا نتائج"
              ) : (
                hits.data.map((item) => (
                  <button
                    className="block w-full break-words p-3 text-start hover:bg-muted disabled:opacity-60"
                    key={item.id}
                    disabled={item.enabled === false || (hr && !item.hr)}
                    onClick={() => select(item)}
                  >
                    {item.name}
                    <small className="block text-muted-foreground">
                      {item.email || "المدير الحالي · " + (item.manager || "غير محدد")}
                    </small>
                    {item.enabled === false
                      ? "تحقق من حالة الحساب وإتاحة صفحة الكتب"
                      : hr && !item.hr
                        ? "لا يحمل دور الموارد البشرية"
                        : ""}
                  </button>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
export function LetterReviewChain() {
  const [kind, setKind] = useState<Kind>("department"),
    [dept, setDept] = useState<PickRow>(),
    [account, setAccount] = useState<PickRow>(),
    [reason, setReason] = useState(""),
    [page, setPage] = useState(0),
    [remove, setRemove] = useState<Rule>();
  const { user } = useAuth(),
    client = useQueryClient();
  const query = useQuery({
    queryKey: ["letter-routing", user?.id, "list", page],
    queryFn: () => request<Config>("list", { page }),
    retry: false,
  });
  const change = useMutation({
    mutationFn: () =>
      remove
        ? request("remove", { id: remove.id, reason })
        : request("add", {
            kind,
            account: account?.id,
            department: kind === "department" ? dept?.id : null,
            reason,
          }),
    onError: (e) => toast.error(e.message),
    onSuccess: () => {
      toast.success("تم تحديث سلسلة الموافقات");
      setReason("");
      setAccount(undefined);
      setRemove(undefined);
      setPage(0);
      for (const key of ["letters", "letter-routing", "operational-alerts"])
        void client.invalidateQueries({ queryKey: [key] });
    },
  });
  return (
    <section dir="rtl" className="space-y-4 text-sm">
      <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Settings2 className="size-5 text-primary" />
          سلسلة الموافقات · الكتب والملحقات
        </h2>
        <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
          {["رئيس كل قسم معني", "مدير الشركة"].map((name, i) => (
            <div key={i} className="contents">
              {i === 1 && (
                <ArrowLeft className="size-4 -rotate-90 text-muted-foreground sm:rotate-0" />
              )}
              <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-4">
                <span className="grid size-8 place-items-center rounded-full bg-primary/10 font-bold text-primary">
                  {i + 1}
                </span>
                <div>
                  <b>{name}</b>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {i ? "اعتماد نهائي بعد كل الأقسام" : "توقيع عن كل قسم في الكتاب"}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 leading-6">
          <ShieldCheck className="size-5 shrink-0 text-primary" />
          <div>
            <b>مدير النظام · صلاحية ثابتة في كل المراحل</b>
            <p>
              مدير الموارد البشرية والمفوّضون لكل المراحل يوقّعون كل خطوة بالترتيب. لا يجوز اعتماد
              كتابك أو مستحقك الشخصي. التفويض لا يمنح صلاحية الصرف.
            </p>
          </div>
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="flex items-center gap-2 font-bold">
            <UserRoundCheck className="size-4 text-primary" />
            {remove ? "سحب التفويض" : "تعديل المراجعين والصلاحيات"}
          </h3>
          {remove ? (
            <p>
              {remove.name} · {kinds[remove.kind]} {remove.department}
            </p>
          ) : (
            <>
              <select
                aria-label="نوع التفويض"
                className="h-11 w-full rounded-lg border bg-background px-3"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as Kind);
                  setAccount(undefined);
                  setDept(undefined);
                }}
              >
                {Object.entries(kinds).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <p className="text-xs leading-6 text-muted-foreground">
                {kind === "director" || kind === "department"
                  ? "المراجعون المحددون يحلّون محل المراجعين الافتراضيين لهذه الخطوة. سحب آخر تفويض يعيد المسار الافتراضي."
                  : kind === "creator"
                    ? "يتيح اختيار المستفيدين من جميع الأقسام وإنشاء الكتب، دون منح حق التوقيع."
                    : "يتيح مراجعة كتب جميع الأقسام في المرحلتين، دون منح حق الإنشاء تلقائياً."}
              </p>
              {kind === "department" && <Picker type="departments" value={dept} select={setDept} />}
              <Picker type="accounts" value={account} select={setAccount} hr={kind === "hr_head"} />
            </>
          )}
          <Input
            value={reason}
            placeholder="سبب التغيير · إلزامي"
            onChange={(e) => setReason(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            يسري على الوارد المعلّق والكتب الجديدة ويحفظ القرارات السابقة.
          </p>
          <div className="flex gap-2">
            <Button
              variant={remove ? "destructive" : "default"}
              disabled={
                change.isPending ||
                !reason.trim() ||
                (!remove && (!account || (kind === "department" && !dept)))
              }
              onClick={() => change.mutate()}
            >
              {remove ? "تأكيد السحب" : "حفظ التفويض"}
            </Button>
            {remove && (
              <Button
                variant="outline"
                onClick={() => {
                  setRemove(undefined);
                  setReason("");
                }}
              >
                إلغاء
              </Button>
            )}
          </div>
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="font-bold">التفويضات الحالية · {query.data?.count ?? "—"}</h3>
          {query.error ? (
            <p role="alert">{query.error.message}</p>
          ) : query.isLoading ? (
            "جارٍ التحميل…"
          ) : !query.data?.rules.length ? (
            "لا توجد تفويضات إضافية. المسار الافتراضي فعّال."
          ) : (
            query.data.rules.map((t) => (
              <div className="flex items-center justify-between gap-2 border-t pt-3" key={t.id}>
                <div>
                  <b>{t.name || t.email}</b>
                  <p className="text-xs text-muted-foreground">
                    {kinds[t.kind]} {t.department}
                  </p>
                  {!t.enabled && <small className="text-destructive">التفويض غير فعّال</small>}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRemove(t);
                    setReason("");
                  }}
                >
                  <Trash2 />
                  سحب
                </Button>
              </div>
            ))
          )}
          {!!query.data && query.data.count > 20 && (
            <div className="flex gap-2">
              <Button disabled={!page} onClick={() => setPage(page - 1)}>
                السابق
              </Button>
              <Button
                disabled={20 * (page + 1) >= query.data.count}
                onClick={() => setPage(page + 1)}
              >
                التالي
              </Button>
            </div>
          )}
          <details>
            <summary className="cursor-pointer py-3 font-bold">آخر تغييرات السلسلة</summary>
            {query.data?.history?.map((h, i) => (
              <p key={i} className="border-t py-2 text-xs leading-6">
                {h.actor} · {h.operation === "add" ? "منح" : "سحب"} {kinds[h.kind]} · {h.name}
                <br />
                {h.reason} · {stamp(h.at)}
              </p>
            ))}
          </details>
        </div>
      </div>
    </section>
  );
}
