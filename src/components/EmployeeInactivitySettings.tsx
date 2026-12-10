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

export function EmployeeInactivitySettings() {
  const qc = useQueryClient();
  const { data, error } = useQuery({
    queryKey: ["employee-inactivity-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employee_inactivity_settings")
        .select("enabled, threshold_days, last_run_at, last_run_count")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [enabled, setEnabled] = useState(true);
  const [days, setDays] = useState("90");
  useEffect(() => {
    if (data) {
      setEnabled(data.enabled);
      setDays(String(data.threshold_days));
    }
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      const n = Number(days);
      if (!Number.isInteger(n) || n < 7 || n > 3650) throw new Error("المدة يجب أن تكون بين 7 و3650 يوماً");
      const { error } = await supabase
        .from("employee_inactivity_settings")
        .update({ enabled, threshold_days: n, updated_at: new Date().toISOString() })
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("تم حفظ قاعدة الانقطاع");
      void qc.invalidateQueries({ queryKey: ["employee-inactivity-settings"] });
    },
    onError: (e) => toast.error(formatErrorMessage(e)),
  });

  const run = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("apply_employee_inactivity_rule");
      if (error) throw error;
      return data;
    },
    onSuccess: (count) => {
      toast.success(`تم تحويل ${count ?? 0} موظف إلى غير نشط`);
      void qc.invalidateQueries({ queryKey: ["employee-inactivity-settings"] });
      void qc.invalidateQueries({ queryKey: ["employees"] });
    },
    onError: (e) => toast.error(formatErrorMessage(e)),
  });

  return (
    <Card className="mt-5">
      <CardHeader>
        <CardTitle>قاعدة انقطاع الموظفين</CardTitle>
        <p className="text-sm text-muted-foreground">
          يتحول الموظف النشط تلقائياً إلى «غير نشط» إذا لم تُسجل له أي بصمة أو حضور ورشة خلال المدة المحددة. يُطبق يومياً، ويعود الموظف نشطاً عند تسجيل بصمة جديدة.
        </p>
      </CardHeader>
      <CardContent className="max-w-xl space-y-5">
        {error ? <p className="text-sm text-destructive">{formatErrorMessage(error)}</p> : null}
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="inactivity-enabled">تفعيل القاعدة</Label>
          <Switch id="inactivity-enabled" checked={enabled} onCheckedChange={setEnabled} />
        </div>
        <div>
          <Label htmlFor="inactivity-days">مدة الانقطاع (بالأيام)</Label>
          <Input id="inactivity-days" type="number" min={7} max={3650} value={days} onChange={(e) => setDays(e.target.value)} />
        </div>
        {data?.last_run_at ? (
          <p className="text-sm text-muted-foreground">
            آخر تطبيق: {new Date(data.last_run_at).toLocaleString("ar-IQ")} — حُوّل {data.last_run_count ?? 0} موظف
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => save.mutate()} disabled={save.isPending}>حفظ القاعدة</Button>
          <Button variant="outline" onClick={() => run.mutate()} disabled={run.isPending}>تطبيق القاعدة الآن</Button>
        </div>
      </CardContent>
    </Card>
  );
}