import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { formatErrorMessage } from "@/lib/error-message";

function archiveRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("تعذر قراءة حالة الأرشفة");
  return value as Record<string, unknown>;
}
const count = (value: unknown) => typeof value === "number" ? value : 0;

export function MovementArchiveSettings() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ["movement-archive-status"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("movement_archive_status");
      if (error) throw error;
      return archiveRecord(data);
    },
  });
  const [enabled, setEnabled] = useState(false);
  const [days, setDays] = useState("90");
  useEffect(() => {
    if (status.data) {
      setEnabled(status.data["enabled"] === true);
      setDays(String(status.data["retention_days"]));
    }
  }, [status.data]);
  const save = useMutation({
    mutationFn: async () => {
      const n = Number(days);
      if (!Number.isInteger(n) || n < 90 || n > 3650) throw new Error("المدة يجب أن تكون بين 90 و3650 يوماً");
      const { error } = await supabase.rpc("configure_movement_archive", { _enabled: enabled, _retention_days: n });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("تم حفظ إعدادات الأرشفة"); void qc.invalidateQueries({ queryKey: ["movement-archive-status"] }); },
    onError: (e) => toast.error(formatErrorMessage(e)),
  });
  const run = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("run_movement_archive");
      if (error) throw error;
      return archiveRecord(data);
    },
    onSuccess: (result) => {
      toast.success(`أُرشفت ${count(result["attendance_count"])} حركة حضور و${count(result["device_count"])} حركة جهاز دون حذف`);
      void qc.invalidateQueries({ queryKey: ["movement-archive-status"] });
    },
    onError: (e) => toast.error(formatErrorMessage(e)),
  });
  const data = status.data;
  const busy = status.isPending || !!status.error || save.isPending || run.isPending;
  const dirty = !!data && (enabled !== (data["enabled"] === true) || days !== String(data["retention_days"]));
  return <Card className="mt-5">
    <CardHeader>
      <CardTitle>أرشفة حركات الحضور والأجهزة</CardTitle>
      <p className="text-sm text-muted-foreground">أرشفة دون حذف: تبقى الحركات الأصلية والتقارير وروابط الرواتب والتدقيق كما هي. لا تقل مساحة التخزين ولا تتغير طريقة احتساب الحضور.</p>
    </CardHeader>
    <CardContent className="max-w-2xl space-y-5">
      {status.isPending && <p role="status">جارٍ تحميل حالة الأرشفة…</p>}
      {status.error && <div role="alert"><p>{formatErrorMessage(status.error)}</p><Button variant="outline" onClick={() => void status.refetch()}>إعادة تحميل الأرشفة</Button></div>}
      {data && <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <p>الحضور: {count(data["attendance_archived"]).toLocaleString("ar-IQ")} مؤرشفة من {count(data["attendance_total"]).toLocaleString("ar-IQ")}</p>
        <p>الأجهزة: {count(data["device_archived"]).toLocaleString("ar-IQ")} مؤرشفة من {count(data["device_total"]).toLocaleString("ar-IQ")}</p>
        <p>حضور مؤهل للأرشفة: {count(data["attendance_pending"]).toLocaleString("ar-IQ")}</p>
        <p>حركات جهاز مؤهلة: {count(data["device_pending"]).toLocaleString("ar-IQ")}</p>
      </div>}
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="movement-archive-enabled">تفعيل الأرشفة الشهرية</Label>
        <Switch id="movement-archive-enabled" checked={enabled} onCheckedChange={setEnabled} disabled={busy} />
      </div>
      <div>
        <Label htmlFor="movement-archive-days">أرشفة الحركات الأقدم من (بالأيام)</Label>
        <Input id="movement-archive-days" type="number" min={90} max={3650} value={days} onChange={(e) => setDays(e.target.value)} disabled={busy} />
      </div>
      <p className="text-sm text-muted-foreground">التشغيل الشهري يوم 2 الساعة 2:31 صباحاً بتوقيت بغداد، حتى 100 ألف حركة لكل سجل. التشغيل اليدوي حتى 5000 حركة لكل سجل؛ كرره إذا بقيت حركات مؤهلة. زيادة المدة لا تلغي الأرشفة السابقة.</p>
      {typeof data?.["last_run_at"] === "string" && <p className="text-sm">آخر تشغيل: {new Date(data["last_run_at"]).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" })}</p>}
      {dirty && <p className="text-sm text-muted-foreground">احفظ التغييرات قبل تشغيل الأرشفة.</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => save.mutate()} disabled={busy}>حفظ إعدادات الأرشفة</Button>
        <Button variant="outline" onClick={() => run.mutate()} disabled={busy || dirty}>أرشفة دفعة الآن</Button>
      </div>
    </CardContent>
  </Card>;
}
