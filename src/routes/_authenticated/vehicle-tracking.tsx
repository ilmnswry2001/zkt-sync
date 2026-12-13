import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { VehicleQrScanner } from "@/components/VehicleQrScanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { formatErrorMessage } from "@/lib/error-message";

export const Route = createFileRoute("/_authenticated/vehicle-tracking")({
  head: () => ({
    meta: [
      { title: "تتبع المركبات" },
      { name: "description", content: "حركات دخول المركبات وخروجها حسب نقطة المسح." },
    ],
  }),
  component: TrackingPage,
});

const db = supabase as any;
const qrPrefix = "zkt-vehicle:";
const field = "rounded-md border bg-background px-3 py-2";
const panel = "space-y-4 rounded-xl border bg-card p-4";
const pageSize = 25;
const searchTerm = (value: string) =>
  value
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .trim()
    .slice(0, 80);

function ErrorText({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-sm text-destructive">
      {formatErrorMessage(error)}
    </p>
  ) : null;
}

function Pager({
  page,
  more,
  change,
}: {
  page: number;
  more: boolean;
  change: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" disabled={!page} onClick={() => change(page - 1)}>
        السابق
      </Button>
      <span>صفحة {page + 1}</span>
      <Button variant="outline" disabled={!more} onClick={() => change(page + 1)}>
        التالي
      </Button>
    </div>
  );
}

function TrackingPage() {
  const { isHR, isAdmin, isOwner, roles, user, permissionsLoading } = useAuth();
  const canScan = roles.includes("security_guard") || roles.includes("site_admin");
  const canViewScan = canScan || isOwner;
  if (permissionsLoading) return <p>جارٍ التحميل…</p>;
  if (!user || (!isHR && !canScan)) return <p>لا تملك صلاحية تتبع المركبات.</p>;
  return (
    <main dir="rtl" className="space-y-5 p-4 md:p-6">
      <h1 className="text-2xl font-bold">تتبع المركبات</h1>
      <Tabs defaultValue={canScan ? "scan" : "history"}>
        <TabsList className="h-auto flex-wrap">
          {canViewScan && <TabsTrigger value="scan">مسح المركبة</TabsTrigger>}
          <TabsTrigger value="history">سجل الحركات</TabsTrigger>
          {isHR && <TabsTrigger value="vehicles">تفعيل المركبات</TabsTrigger>}
          {isAdmin && <TabsTrigger value="posts">نقاط الحراسة</TabsTrigger>}
        </TabsList>
        {canViewScan && (
          <TabsContent value="scan">
            <Scan userId={user.id} canScan={canScan} />
          </TabsContent>
        )}
        <TabsContent value="history">
          <History userId={user.id} />
        </TabsContent>
        {isHR && (
          <TabsContent value="vehicles">
            <Vehicles />
          </TabsContent>
        )}
        {isAdmin && (
          <TabsContent value="posts">
            <Posts />
          </TabsContent>
        )}
      </Tabs>
    </main>
  );
}

function Vehicles() {
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const [label, setLabel] = useState<{ token: string; name: string; no: string }>();
  const svg = useRef<SVGSVGElement>(null);
  const vehicles = useQuery({
    queryKey: ["tracking-vehicles", term, page],
    queryFn: async () => {
      let q = db
        .from("vehicles")
        .select("id,name,vehicle_no,vehicle_tracking_codes(token)")
        .eq("is_active", true);
      const s = searchTerm(term);
      if (s) q = q.or(`vehicle_no.ilike.%${s}%,name.ilike.%${s}%`);
      const { data, error } = await q
        .order("vehicle_no")
        .range(page * pageSize, (page + 1) * pageSize);
      if (error) throw error;
      return data as {
        id: string;
        name: string;
        vehicle_no: string;
        vehicle_tracking_codes: { token: string } | null;
      }[];
    },
  });
  const activate = useMutation({
    mutationFn: async (v: NonNullable<typeof vehicles.data>[number]) => {
      let token = v.vehicle_tracking_codes?.token;
      if (!token) {
        const { error } = await db.from("vehicle_tracking_codes").insert({ vehicle_id: v.id });
        if (error && error.code !== "23505") throw error;
        const result = await db
          .from("vehicle_tracking_codes")
          .select("token")
          .eq("vehicle_id", v.id)
          .single();
        if (result.error) throw result.error;
        token = result.data.token as string;
        void vehicles.refetch();
      }
      setLabel({ token, name: v.name, no: v.vehicle_no });
    },
  });
  return (
    <section className={panel}>
      <Input
        aria-label="بحث المركبات"
        placeholder="ابحث برقم المركبة أو اسمها"
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setPage(0);
        }}
      />
      <ErrorText error={vehicles.error || activate.error} />
      {vehicles.isLoading && <p>جارٍ تحميل المركبات…</p>}
      {vehicles.data?.length === 0 && <p>لا توجد مركبات مطابقة.</p>}
      {label && (
        <div className="flex flex-col items-center gap-2 rounded-lg border p-4">
          <strong>
            {label.name} · {label.no}
          </strong>
          <QRCodeSVG ref={svg} value={qrPrefix + label.token} size={220} marginSize={4} />
          <Button
            variant="outline"
            onClick={() => {
              if (!svg.current) return;
              const link = document.createElement("a");
              link.href =
                "data:image/svg+xml;charset=utf-8," +
                encodeURIComponent(new XMLSerializer().serializeToString(svg.current));
              link.download = `مركبة-${label.no}.svg`;
              link.click();
            }}
          >
            تنزيل الرمز للطباعة
          </Button>
        </div>
      )}
      {vehicles.data?.slice(0, pageSize).map((v) => (
        <div key={v.id} className="flex items-center justify-between gap-2 border-b pb-2">
          <span>
            {v.name} · {v.vehicle_no}
          </span>
          <Button
            disabled={activate.isPending}
            variant={v.vehicle_tracking_codes ? "outline" : "default"}
            onClick={() => activate.mutate(v)}
          >
            {v.vehicle_tracking_codes ? "عرض الرمز" : "تفعيل المركبة"}
          </Button>
        </div>
      ))}
      <Pager page={page} more={(vehicles.data?.length ?? 0) > pageSize} change={setPage} />
    </section>
  );
}

function Scan({ userId, canScan }: { userId: string; canScan: boolean }) {
  const [direction, setDirection] = useState("in");
  const [receipt, setReceipt] = useState("");
  const pending = useRef(false);
  const retry = useRef<{ code: string; direction: string; id: string } | null>(null);
  const qc = useQueryClient();
  const post = useQuery({
    queryKey: ["vehicle-post", userId],
    queryFn: async () => {
      const { data, error } = await db.rpc("my_vehicle_post");
      if (error) throw error;
      return data;
    },
  });
  const scan = useMutation({
    mutationFn: async (code: string) => {
      if (
        !code.startsWith(qrPrefix) ||
        !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(code.slice(qrPrefix.length))
      )
        throw new Error("هذا الرمز لا يخص مركبة مفعّلة");
      if (retry.current?.code !== code || retry.current.direction !== direction)
        retry.current = { code, direction, id: crypto.randomUUID() };
      const { data, error } = await db.rpc("scan_vehicle", {
        p_token: code.slice(qrPrefix.length),
        p_direction: direction,
        p_request: retry.current.id,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      retry.current = null;
      setReceipt(
        `${data.direction === "in" ? "دخول" : "خروج"} · ${data.vehicle_name} (${data.vehicle_no}) · ${data.location_name}`,
      );
      toast.success("سُجّلت الحركة");
      void qc.invalidateQueries({ queryKey: ["vehicle-history"] });
    },
    onSettled: () => {
      pending.current = false;
    },
  });
  return (
    <section className={panel}>
      <ErrorText error={post.error || scan.error} />
      {!canScan ? (
        <p>يمكنك مراجعة نقطة المسح. تسجيل الحركة يتطلب حساب حراسة أو مسؤول موقع مرتبطاً بنقطة فعلية.</p>
      ) : post.isLoading ? (
        <p>جارٍ تحميل نقطة المسح…</p>
      ) : !post.data && !post.error ? (
        <p>اطلب من مدير النظام ربط حسابك بنقطة حراسة.</p>
      ) : null}
      {post.data && (
        <p>
          نقطة المسح · <strong>{post.data}</strong>
        </p>
      )}
      <label className="flex flex-col gap-2">
        نوع الحركة
        <select
          className={field}
          value={direction}
          disabled={scan.isPending}
          onChange={(e) => setDirection(e.target.value)}
        >
          <option value="in">دخول</option>
          <option value="out">خروج</option>
        </select>
      </label>
      <VehicleQrScanner
        disabled={!canScan || !post.data || scan.isPending}
        onScan={(code) => {
          if (canScan && post.data && !pending.current) {
            pending.current = true;
            setReceipt("");
            scan.mutate(code);
          }
        }}
      />
      {scan.isPending && <p>جارٍ تسجيل الحركة…</p>}
      {receipt && (
        <p role="status" className="font-semibold text-primary">
          {receipt}
        </p>
      )}
    </section>
  );
}

function History({ userId }: { userId: string }) {
  const [day, setDay] = useState(todayInBaghdad);
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const history = useQuery({
    queryKey: ["vehicle-history", userId, day, term, page],
    enabled: !!day,
    queryFn: async () => {
      const start = new Date(day + "T00:00:00+03:00");
      const end = new Date(start.getTime() + 86400000);
      let q = db
        .from("vehicle_movements")
        .select(
          "id,vehicle_name,vehicle_no,location_name,scanned_at,arrived_at,direction,scanner_name",
        )
        .gte("scanned_at", start.toISOString())
        .lt("scanned_at", end.toISOString());
      const s = searchTerm(term);
      if (s) q = q.or(`vehicle_no.ilike.%${s}%,vehicle_name.ilike.%${s}%`);
      const { data, error } = await q
        .order("scanned_at", { ascending: false })
        .order("id", { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize);
      if (error) throw error;
      return data as {
        id: number;
        vehicle_name: string;
        vehicle_no: string;
        location_name: string;
        scanned_at: string;
        arrived_at: string | null;
        direction: string;
        scanner_name: string;
      }[];
    },
  });
  return (
    <section className={panel}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          اليوم بتوقيت بغداد
          <Input
            type="date"
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label>
          المركبة
          <Input
            placeholder="الرقم أو الاسم"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      <ErrorText error={history.error} />
      {history.isLoading && <p>جارٍ تحميل الحركات…</p>}
      {history.data?.length === 0 && <p>لا توجد حركات مطابقة لهذا اليوم.</p>}
      <ol className="divide-y">
        {history.data?.slice(0, pageSize).map((m) => (
          <li key={m.id} className="grid gap-2 py-3 sm:grid-cols-[6rem_1fr_1fr]">
            <time className="font-mono" dateTime={m.scanned_at}>
              {new Date(m.scanned_at).toLocaleTimeString("ar-IQ", {
                timeZone: "Asia/Baghdad",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
            <strong>
              {m.vehicle_name} · {m.vehicle_no}
            </strong>
            <div>
              <b className="text-primary">{m.direction === "in" ? "دخول" : "خروج"}</b> ·{" "}
              {m.location_name}
              <p className="text-sm text-muted-foreground">
                {m.scanner_name}
                {m.arrived_at &&
                  " · مدة البقاء " +
                    Math.floor((Date.parse(m.scanned_at) - Date.parse(m.arrived_at)) / 60000) +
                    " دقيقة"}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <Pager page={page} more={(history.data?.length ?? 0) > pageSize} change={setPage} />
    </section>
  );
}

function Posts() {
  const [role, setRole] = useState("security_guard");
  const [accountTerm, setAccountTerm] = useState("");
  const [user, setUser] = useState("");
  const [kind, setKind] = useState("sites");
  const [term, setTerm] = useState("");
  const [place, setPlace] = useState("");
  const qc = useQueryClient();
  const accounts = useQuery({
    queryKey: ["vehicle-post-accounts", role, accountTerm],
    queryFn: async () => {
      const { data, error } = await db.rpc("read_account_directory", {
        p_search: accountTerm,
        p_role: role,
        p_page: 0,
      });
      if (error) throw error;
      return data.accounts as { id: string; full_name: string; email: string }[];
    },
  });
  const places = useQuery({
    queryKey: ["vehicle-post-places", kind, term],
    queryFn: async () => {
      let q = db
        .from(kind)
        .select(kind === "sites" ? "id,name,ctr_code" : "id,name")
        .ilike("name", "%" + searchTerm(term) + "%");
      q = kind === "sites" ? q.eq("status", "active") : q.eq("is_active", true);
      const { data, error } = await q.order("name").limit(30);
      if (error) throw error;
      return data as { id: string; name: string; ctr_code?: string }[];
    },
  });
  const current = useQuery({
    queryKey: ["assigned-vehicle-post", user],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await db
        .from("vehicle_tracking_posts")
        .select("sites(name,ctr_code),daily_workshops(name)")
        .eq("user_id", user)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await db
        .from("vehicle_tracking_posts")
        .upsert({
          user_id: user,
          site_id: kind === "sites" ? place : null,
          workshop_id: kind === "daily_workshops" ? place : null,
        });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("تم حفظ نقطة الحراسة");
      void qc.invalidateQueries({ queryKey: ["assigned-vehicle-post"] });
      void qc.invalidateQueries({ queryKey: ["vehicle-post"] });
    },
  });
  return (
    <section className={panel}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="flex flex-col gap-2">
            نوع الحساب
            <select
              className={field}
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setUser("");
              }}
            >
              <option value="security_guard">حارس</option>
              <option value="site_admin">إداري موقع</option>
            </select>
          </label>
          <Input
            aria-label="بحث الحسابات"
            placeholder="ابحث بالاسم أو البريد"
            value={accountTerm}
            onChange={(e) => {
              setAccountTerm(e.target.value);
              setUser("");
            }}
          />
          <select
            className={field + " w-full"}
            aria-label="الحساب"
            value={user}
            onChange={(e) => setUser(e.target.value)}
          >
            <option value="">اختر الحساب</option>
            {accounts.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name} · {a.email}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="flex flex-col gap-2">
            نوع نقطة المسح
            <select
              className={field}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setPlace("");
              }}
            >
              <option value="sites">موقع</option>
              <option value="daily_workshops">ورشة</option>
            </select>
          </label>
          <Input
            aria-label="بحث المواقع والورش"
            placeholder="ابحث باسم الموقع أو الورشة"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setPlace("");
            }}
          />
          <select
            className={field + " w-full"}
            aria-label="نقطة المسح"
            value={place}
            onChange={(e) => setPlace(e.target.value)}
          >
            <option value="">اختر نقطة المسح</option>
            {places.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.ctr_code && p.ctr_code + " · "}
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {user && current.isSuccess && (
        <p>
          النقطة الحالية ·{" "}
          {current.data?.sites?.name ?? current.data?.daily_workshops?.name ?? "غير معيّنة"}
        </p>
      )}
      <ErrorText error={accounts.error || places.error || current.error || save.error} />
      <Button disabled={!user || !place || save.isPending} onClick={() => save.mutate()}>
        حفظ نقطة الحراسة
      </Button>
    </section>
  );
}
