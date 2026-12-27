import { OperationsPage, Grid, Preview } from "@/components/OperationsSheet";
import { direction, displayLocale, ui } from "@/lib/ui-language";
import { formatErrorMessage } from "@/lib/error-message";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { todayInBaghdad } from "@/lib/date-time";
import { useAuth } from "@/hooks/use-auth";
import { permissionsDb } from "@/lib/permissions-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Edit3,
  ListChecks,
  Loader2,
  Plus,
  Trash2,
  Send,
  Megaphone,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({ meta: [{ title: ui("مهامي اليومية") }] }),
  component: EmployeeTasksPage,
});

type TaskStatus = "completed" | "in_progress";
type Task = {
  employee: {full_name:string;employee_no:string}|null;
  id: string;
  employee_id: string | null;
  task_date: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  duration_minutes: number;
  archived_at: string | null;
  created_by: string;
  department_id: string | null;
};
type GuidanceNote = {
  id: string;
  title: string;
  content: string;
  guidance_date: string;
  created_at: string;
  read_at: string | null;
  target_user_id: string;
};
type GuidanceProfile = { id: string; full_name: string | null; email: string | null };

const today = todayInBaghdad();
const normalizePersonName = (value: string = "") =>
  value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
const emptyForm = {
  title: "",
  description: "",
  status: "completed" as TaskStatus,
  duration: "",
};

function playTaskSavedSound() {
  if (typeof window === "undefined") return;
  const AudioContextClass =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;
  const context = new AudioContextClass();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(880, context.currentTime);
  oscillator.frequency.setValueAtTime(1175, context.currentTime + 0.12);
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.18, context.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.28);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.3);
  oscillator.addEventListener("ended", () => void context.close());
}

function EmployeeTasksPage() {
  const { user, isAdmin, isHR, roles, canCreateTasks } = useAuth();
  const queryClient = useQueryClient();
  const canManageAll = isAdmin || isHR || roles.includes("supervisor");
  const currentEmployeeQuery = useQuery({
    queryKey: ["employee-tasks", "current-employee", user?.id, user?.email],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, email, full_name, department_id")
        .eq("status", "active");
      if (error) throw error;
      const accountName = String(user?.user_metadata?.full_name ?? "");
      const email = user?.email?.trim().toLowerCase();
      return (
        (data ?? []).find((employee) => email && employee.email?.trim().toLowerCase() === email) ??
        (data ?? []).find(
          (employee) =>
            normalizePersonName(employee.full_name) === normalizePersonName(accountName),
        ) ??
        null
      );
    },
  });
  const currentEmployee = currentEmployeeQuery.data;
  const [activeTab, setActiveTab] = useState<"daily" | "archive" | "guidance">("daily");
  const [selectedDate, setSelectedDate] = useState(today);
  const [archiveFrom, setArchiveFrom] = useState("");
  const [archiveTo, setArchiveTo] = useState("");
  const [messageId,setMessageId]=useState<number>();
  const [source,setSource]=useState("");
  const [form, setForm] = useState(emptyForm);
  useEffect(() => {
    if (!user || !canCreateTasks || location.hash !== "#quick-chat") return;
    const key = "quick-chat:task:" + user.id;
    const text = sessionStorage.getItem(key);
    if (!text) return;
    sessionStorage.removeItem(key);
    const sourceKey="quick-chat:source:"+user.id;
    const [room,mid]=(sessionStorage.getItem(sourceKey)??"").split("#");
    setMessageId(Number(mid));
    if(room&&/^[0-9a-f-]{36}$/i.test(room))setSource(room);
    sessionStorage.removeItem(sourceKey);
    setForm({ ...emptyForm, status: "in_progress" });
    toast.info("راجع مسودة المهمة وأكمل بياناتها قبل الحفظ");
  }, [user, canCreateTasks]);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [guidanceDepartmentId, setGuidanceDepartmentId] = useState("");
  const [departmentGuidanceContent, setDepartmentGuidanceContent] = useState("");
  const [isSendingDepartmentGuidance, setIsSendingDepartmentGuidance] = useState(false);
  const departmentsQuery = useQuery({
    queryKey: ["employee-tasks", "assigned-departments", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await permissionsDb
        .from("user_departments")
        .select("department_id")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map((item) => item.department_id as string);
    },
  });
  const assignedDepartmentId = departmentsQuery.data?.[0] ?? null;
  const guidanceDepartmentsQuery = useQuery({
    queryKey: ["employee-tasks", "guidance-departments"],
    enabled: isAdmin || isHR,
    queryFn: async () => {
      const { data, error } = await supabase.from("departments").select("id, name").order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const guidanceDepartments = guidanceDepartmentsQuery.data ?? [];
  const selectedGuidanceDepartmentId = guidanceDepartments.some(
    (department) => department.id === guidanceDepartmentId,
  )
    ? guidanceDepartmentId
    : (guidanceDepartments[0]?.id ?? "");
  const departmentGuidanceQuery = useQuery({
    queryKey: ["employee-tasks", "department-guidance", selectedGuidanceDepartmentId, selectedDate],
    enabled: Boolean((isAdmin || isHR) && selectedGuidanceDepartmentId),
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("team_guidance_notes")
        .select("id, content")
        .eq("department_id", selectedGuidanceDepartmentId)
        .eq("note_date", selectedDate)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; content: string } | null;
    },
  });
  useEffect(
    () => setDepartmentGuidanceContent(departmentGuidanceQuery.data?.content ?? ""),
    [departmentGuidanceQuery.data?.id, departmentGuidanceQuery.data?.content],
  );
  const sendDepartmentGuidance = async () => {
    const content = departmentGuidanceContent.trim();
    if (!selectedGuidanceDepartmentId) return toast.error(ui("اختر القسم أولاً"));
    if (!content) return toast.error(ui("اكتب نص التوجيه قبل إرساله"));
    if (content.length > 3000) return toast.error(ui("يجب ألا يتجاوز التوجيه 3000 حرف"));
    if (!user) return toast.error(ui("يجب تسجيل الدخول أولاً"));
    setIsSendingDepartmentGuidance(true);
    try {
      const client = supabase as any;
      const result = departmentGuidanceQuery.data?.id
        ? await client
            .from("team_guidance_notes")
            .update({ content })
            .eq("id", departmentGuidanceQuery.data.id)
        : await client
            .from("team_guidance_notes")
            .insert({
              department_id: selectedGuidanceDepartmentId,
              note_date: selectedDate,
              content,
              author_id: user.id,
            });
      if (result.error) return toast.error((ui("تعذر إرسال التوجيه: ") + (formatErrorMessage(result.error))));
      await queryClient.invalidateQueries({ queryKey: ["employee-tasks", "department-guidance"] });
      toast.success(ui("تم إرسال التوجيه إلى القسم"));
    } finally {
      setIsSendingDepartmentGuidance(false);
    }
  };
  const guidanceQuery = useQuery({
    queryKey: ["employee-guidance", isAdmin ? "all" : user?.id],
    enabled: Boolean(user) && activeTab === "guidance",
    refetchInterval: activeTab === "guidance" ? 30_000 : false,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      let query = (supabase as any)
        .from("employee_guidance_notes")
        .select("id, title, content, guidance_date, created_at, read_at, target_user_id")
        .order("created_at", { ascending: false })
        .limit(500);
      if (!isAdmin) query = query.eq("target_user_id", user!.id);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as GuidanceNote[];
    },
  });

  const guidanceProfilesQuery = useQuery({
    queryKey: ["employee-guidance", "profiles"],
    enabled: isAdmin && activeTab === "guidance",
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email");
      if (error) throw error;
      return (data ?? []) as GuidanceProfile[];
    },
  });
  const guidanceProfileById = new Map(
    (guidanceProfilesQuery.data ?? []).map((profile) => [profile.id, profile]),
  );

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`employee-guidance-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "employee_guidance_notes",
          ...(isAdmin ? {} : { filter: `target_user_id=eq.${user.id}` }),
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["employee-guidance"] });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, queryClient, user]);

  const activeTasksQuery = useQuery({
    queryKey: ["employee-tasks", "active", selectedDate, user?.id, canManageAll],
    queryFn: async () => {
      let query = supabase
        .from("employee_tasks")
        .select(
          "id, employee_id, task_date, title, description, status, duration_minutes, archived_at, created_by, department_id, employee:employees!employee_tasks_employee_id_fkey(full_name,employee_no)",
        )
        .eq("task_date", selectedDate)
        .is("archived_at", null)
        .order("created_at", { ascending: false });
      if (!canManageAll && user?.id) query = query.eq("created_by", user.id);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as Task[];
    },
    enabled: Boolean(user),
  });

  const templatesQuery = useQuery({
    queryKey: ["employee-tasks", "templates", currentEmployee?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("team_task_templates")
        .select("id, title, description, recurrence_rule, interval_days, start_date, end_date, scheduled_time, assignee_employee_ids, department_id, priority")
        .eq("active", true);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const dueTemplates = useMemo(() => {
    const d = new Date(selectedDate + "T00:00:00");
    return (templatesQuery.data ?? []).filter((t) => {
      const ids: string[] = t.assignee_employee_ids ?? [];
      const mine = ids.length
        ? currentEmployee && ids.includes(currentEmployee.id)
        : currentEmployee && t.department_id === currentEmployee.department_id;
      if (!mine) return false;
      if (selectedDate < t.start_date || (t.end_date && selectedDate > t.end_date)) return false;
      const s = new Date(t.start_date + "T00:00:00");
      const diff = Math.round((d.getTime() - s.getTime()) / 86400000);
      switch (t.recurrence_rule) {
        case "weekdays": return d.getDay() !== 5;
        case "weekly": return d.getDay() === s.getDay();
        case "monthly": return d.getDate() === s.getDate();
        case "interval": return diff % Math.max(1, t.interval_days ?? 1) === 0;
        default: return true;
      }
    });
  }, [templatesQuery.data, currentEmployee, selectedDate]);
  const completeTemplate = async (t: any) => {
    if (!user) return;
    const { error } = await supabase.from("employee_tasks").insert({
      title: t.title,
      description: t.description,
      task_date: selectedDate,
      status: "completed",
      duration_minutes: 0,
      created_by: user.id,
      employee_id: currentEmployee?.id ?? null,
      department_id: currentEmployee?.department_id ?? t.department_id,
    } as any);
    if (error) return toast.error(ui(formatErrorMessage(error)));
    await queryClient.invalidateQueries({ queryKey: ["employee-tasks"] });
    toast.success(ui("تم إنجاز المهمة المجدولة"));
  };

  const archiveQuery = useQuery({
    queryKey: ["employee-tasks", "archive", archiveFrom, archiveTo, canManageAll, user?.id],
    queryFn: async () => {
      let query = supabase
        .from("employee_tasks")
        .select(
          "id, employee_id, task_date, title, description, status, duration_minutes, archived_at, created_by, department_id, employee:employees!employee_tasks_employee_id_fkey(full_name,employee_no)",
        )
        .not("archived_at", "is", null)
        .order("task_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (archiveFrom) query = query.gte("task_date", archiveFrom);
      if (archiveTo) query = query.lte("task_date", archiveTo);
      if (!canManageAll && user?.id) query = query.eq("created_by", user.id);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as Task[];
    },
    enabled: Boolean(user) && activeTab === "archive",
  });

  const activeTasks = useMemo(() => activeTasksQuery.data ?? [], [activeTasksQuery.data]);
  const archivedTasks = archiveQuery.data ?? [];
  const owned=(activeTab==="archive"?archivedTasks:activeTasks).filter(t=>t.created_by===user?.id).map(t=>t.id);
  const visibleTaskIds=(activeTab==="archive"?archivedTasks:activeTasks).map(t=>t.id);
  const profiles=useQuery({
    queryKey:["employee-tasks","job-version",user?.id,visibleTaskIds],enabled:(isAdmin||isHR)&&visibleTaskIds.length>0&&activeTab!=="guidance",retry:false,gcTime:0,
    queryFn:async()=>{
      const labels=new Map<string,string>();
      for(let i=0;i<visibleTaskIds.length;i+=50){
        const {data,error}=await supabase.from("task_effective_profiles" as never).select("*").in("task_id",visibleTaskIds.slice(i,i+50));
        if(error) throw error;
        for(const v of data as unknown as {task_id:string;position:string;version:number;effective:string}[]) labels.set(v.task_id,v.position+" · نسخة "+v.version+" · "+v.effective);
      }
      return labels;
    }
  });
  const origins=useQuery({
    queryKey:["employee-tasks","origins",user?.id,owned],enabled:owned.length>0 && activeTab!=="guidance",retry:false,
    queryFn:async()=>{
      const links=new Map<string,string>();
      for(let i=0;i<owned.length;i+=50){
        const {data,error}=await supabase.from("task_message_links" as never).select("task_id,room_id,message_id").in("task_id",owned.slice(i,i+50));
        if(error) throw error;
        for(const l of data as unknown as {task_id:string;room_id:string;message_id:number}[]) links.set(l.task_id,"/quick-chat?c="+l.room_id+"#message-"+l.message_id);
      }
      return links;
    }
  });
  const stats = useMemo(
    () => ({
      total: activeTasks.length,
      completed: activeTasks.filter((task) => task.status === "completed").length,
      inProgress: activeTasks.filter((task) => task.status === "in_progress").length,
      minutes: activeTasks.reduce((sum, task) => sum + Number(task.duration_minutes || 0), 0),
      completionRate: activeTasks.length
        ? Math.round(
            (activeTasks.filter((task) => task.status === "completed").length /
              activeTasks.length) *
              100,
          )
        : 0,
    }),
    [activeTasks],
  );

  const markGuidanceRead = async (note: GuidanceNote) => {
    if (note.read_at || !user || isAdmin) return;
    await (supabase as any)
      .from("employee_guidance_notes")
      .update({ read_at: new Date().toISOString() })
      .eq("id", note.id)
      .eq("target_user_id", user.id);
    await queryClient.invalidateQueries({ queryKey: ["employee-guidance", user.id] });
  };

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["employee-tasks"] });
  };
  const resetForm = () => {
    setForm(emptyForm);
    setSource("");
    setEditingTask(null);
  };
  const saveTask = async () => {
    if (!user) return toast.error(ui("يجب تسجيل الدخول أولاً"));
    if (!canCreateTasks)
      return toast.error(
        ui("لا يسمح لك بإضافة أو تعديل المهام. يسمح بذلك مدخل البيانات وإداري الموقع فقط."),
      );
    if (selectedDate > today) return toast.error(ui("لا يمكن تسجيل مهمة بتاريخ مستقبلي"));
    if (form.title.trim().length < 2) return toast.error(ui("اكتب عنوان المهمة بوضوح"));
    const payload = {
      task_date: selectedDate,
      title: form.title.trim(),
      description: form.description.trim() || null,
      status: form.status,
      duration_minutes: Math.max(0, Number(form.duration) || 0),
      created_by: editingTask?.created_by ?? user.id,
      employee_id: editingTask ? editingTask.employee_id : currentEmployee?.id ?? null,
      department_id: editingTask ? editingTask.department_id : assignedDepartmentId,
    };
    const result = editingTask
      ? await supabase
          .from("employee_tasks")
          .update(payload as never)
          .eq("id", editingTask.id).select("id").single()
      : source && messageId ? await supabase.rpc("create_chat_task" as never,{p_task:payload,p_room:source,p_message:messageId} as never)
      : await supabase.from("employee_tasks").insert(payload as never).select("id").single();
    if (result.error) {
      if (result.error.code === "23502" && result.error.message.includes("employee_id")) {
        return toast.error(
          ui("قاعدة البيانات ما زالت تشترط employee_id. نفّذ كود تحديث جدول employee_tasks في Lovable Cloud SQL editor ثم أعد المحاولة."),
        );
      }
      return toast.error(ui(formatErrorMessage(result.error)));
    }
    await invalidate();
    resetForm();
    playTaskSavedSound();
    toast.success(editingTask ? ui("تم تعديل المهمة") : ui("تمت إضافة المهمة"));
  };
  const editTask = (task: Task) => {
    setSource("");
    setEditingTask(task);
    setSelectedDate(task.task_date);
    setForm({
      title: task.title,
      description: task.description ?? "",
      status: task.status,
      duration: String(task.duration_minutes || ""),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const archiveTask = async (task: Task, restore = false) => {
    if (!restore && !window.confirm(ui("هل تريد أرشفة هذه المهمة؟ ستبقى محفوظة في الأرشيف."))) return;
    const { error } = await supabase
      .from("employee_tasks")
      .update({ archived_at: restore ? null : new Date().toISOString() })
      .eq("id", task.id);
    if (error) return toast.error(ui(formatErrorMessage(error)));
    await invalidate();
    toast.success(restore ? ui("تمت استعادة المهمة") : ui("تمت أرشفة المهمة"));
  };
  const deleteTask = async (task: Task) => {
    if (!isAdmin && task.created_by !== user?.id) {
      return toast.error(ui("حذف مهام الآخرين متاح لمدير النظام فقط"));
    }
    if (!window.confirm(ui("سيتم حذف المهمة نهائياً. هل أنت متأكد؟"))) return;
    const { error } = await supabase.from("employee_tasks").delete().eq("id", task.id);
    if (error) return toast.error(ui(formatErrorMessage(error)));
    await invalidate();
    toast.success(ui("تم حذف المهمة"));
  };
  const deleteGuidance = async (note: GuidanceNote) => {
    if (!isAdmin) return toast.error(ui("حذف التوجيهات متاح لمدير النظام فقط"));
    if (!window.confirm(ui("سيتم حذف هذا التوجيه نهائياً من حساب المستلم. هل تريد المتابعة؟"))) return;
    const { data, error } = await (supabase as any)
      .from("employee_guidance_notes")
      .delete()
      .eq("id", note.id)
      .select("id");
    if (error) return toast.error((ui("تعذر حذف التوجيه: ") + (formatErrorMessage(error))));
    if (!data?.length) return toast.error(ui("لم يتم حذف التوجيه؛ تحقق من صلاحية مدير النظام."));
    await queryClient.invalidateQueries({ queryKey: ["employee-guidance"] });
    toast.success(ui("تم حذف التوجيه"));
  };

  const ownerName = (t:Task)=>t.employee?.full_name || (t.created_by===user?.id ? "سجلي الشخصي" : "الاسم غير متاح");
  const renderTaskRow = (task: Task, archived = false) => (
    <div key={task.id} className={"rounded-xl border border-s-4 bg-card p-4 space-y-3 "+(task.status==="completed"?"border-s-primary":"border-s-amber-500")}>
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-base">{task.title}</h3>
            <Badge variant={task.status === "completed" ? "default" : "secondary"}>
              {task.status === "completed" ? ui("منجزة") : ui("قيد التنفيذ")}
            </Badge>
            {archived && <Badge variant="outline">{ui("مؤرشفة")}</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{ownerName(task)} · {task.task_date}</p>
          {profiles.data?.has(task.id)&&<p className="text-sm text-muted-foreground">الوصف الساري يوم المهمة · {profiles.data.get(task.id)}</p>}
          {origins.data?.has(task.id) && <a className="text-sm text-primary underline" href={origins.data.get(task.id)}>فتح الرسالة الأصلية</a>}
          {task.description && (
            <p className="mt-3 whitespace-pre-wrap text-sm">{task.description}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Preview title="طباعة المهمة">
            <OperationsPage title="بطاقة متابعة مهمة" date={task.task_date} subject={task.title} code={archived?"الأرشيف":"سجل العمل"} status={task.status==="completed"?"منجزة":"قيد التنفيذ"}
              metrics={[["الموظف",ownerName(task)],["الرقم الوظيفي",task.employee?.employee_no],["المدة · دقيقة",task.duration_minutes]]} signatures={["الموظف","مسؤول المتابعة"]}>
              {profiles.data?.has(task.id)&&<p>الوصف الساري · {profiles.data.get(task.id)}</p>}
              <div className="fleet-notes"><b>تفاصيل المهمة</b><p>{task.description||"—"}</p></div>
              <div className="fleet-line">ملاحظات المتابعة</div>
            </OperationsPage>
          </Preview>
          {task.duration_minutes > 0 && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Clock3 className="w-3.5 h-3.5" /> {task.duration_minutes}{ui(" دقيقة")}</span>
          )}
          {!archived && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => editTask(task)}
              title={ui("تعديل")}
              aria-label={ui("تعديل")}
            >
              <Edit3 className="w-4 h-4" />
            </Button>
          )}
          {!archived && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => void archiveTask(task)}
              title={ui("أرشفة")}
              aria-label={ui("أرشفة")}
            >
              <Archive className="w-4 h-4 text-warning" />
            </Button>
          )}
          {archived && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => void archiveTask(task, true)}
              title={ui("استعادة")}
              aria-label={ui("استعادة")}
            >
              <ArchiveRestore className="w-4 h-4 text-success" />
            </Button>
          )}
          {(isAdmin || task.created_by === user?.id) && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => void deleteTask(task)}
              title={ui("حذف")}
              aria-label={ui("حذف")}
            >
              <Trash2 className="w-4 h-4 text-destructive" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-7 h-7 text-primary" />
            <h1 className="text-3xl font-bold">{ui("مهامي اليومية")}</h1>
          </div>
          <p className="text-muted-foreground mt-1">{ui("سجل الأعمال المنجزة خلال اليوم مع متابعة وإرشفة كاملة")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="task-date" className="whitespace-nowrap">{ui("تاريخ المهام")}</Label>
          <Input
            id="task-date"
            type="date"
            max={today}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard label={ui("إجمالي المهام")} value={stats.total} icon={ListChecks} />
        <StatCard label={ui("منجزة")} value={stats.completed} icon={CheckCircle2} />
        <StatCard label={ui("قيد التنفيذ")} value={stats.inProgress} icon={Clock3} />
        <StatCard label={ui("إجمالي الدقائق")} value={stats.minutes} icon={Clock3} />
        <StatCard
          label={ui("نسبة الإنجاز")}
          value={stats.completionRate}
          suffix="%"
          icon={CheckCircle2}
        />
      </div>
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as "daily" | "archive" | "guidance")}
        dir={direction()}
      >
        <TabsList>
          <TabsTrigger value="daily">{ui("إدخال ومتابعة المهام")}</TabsTrigger>
          <TabsTrigger value="archive">{ui("أرشيف المهام")}</TabsTrigger>
          <TabsTrigger value="guidance">{ui("توجيهات مدير القسم")}</TabsTrigger>
        </TabsList>
        <TabsContent value="daily" className="space-y-5">
          {(isAdmin || isHR) && (
            <Card className="overflow-hidden rounded-2xl border-teal-200 bg-gradient-to-br from-teal-50 via-white to-emerald-50 shadow-sm dark:border-teal-900 dark:from-teal-950/40 dark:via-card dark:to-emerald-950/20">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Megaphone className="h-5 w-5 text-teal-700 dark:text-teal-300" />{ui(" إرسال توجيه للقسم")}</CardTitle>
                <p className="text-sm text-muted-foreground">{ui("اكتب تعليمات اليوم لتظهر لأعضاء القسم في مهامي اليومية.")}</p>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-[minmax(13rem,0.7fr)_1.5fr]">
                <div className="space-y-2">
                  <Label htmlFor="guidance-department">{ui("القسم")}</Label>
                  <select
                    id="guidance-department"
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={selectedGuidanceDepartmentId}
                    onChange={(event) => setGuidanceDepartmentId(event.target.value)}
                  >
                    <option value="" disabled>{ui("اختر القسم")}</option>
                    {guidanceDepartments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-muted-foreground">{ui("التوجيه مرتبط بتاريخ ")}{selectedDate}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="daily-guidance">{ui("نص التوجيه")}</Label>
                  <Textarea
                    id="daily-guidance"
                    value={departmentGuidanceContent}
                    onChange={(event) => setDepartmentGuidanceContent(event.target.value)}
                    maxLength={3000}
                    placeholder={ui("اكتب الأولويات والتعليمات المطلوبة من الفريق...")}
                    className="min-h-24 bg-background"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {departmentGuidanceContent.length}/3000
                      {departmentGuidanceQuery.data ? ui(" · توجيه محفوظ") : ""}
                    </span>
                    <Button
                      onClick={() => void sendDepartmentGuidance()}
                      disabled={
                        isSendingDepartmentGuidance ||
                        departmentGuidanceQuery.isLoading ||
                        !selectedGuidanceDepartmentId ||
                        guidanceDepartmentsQuery.isLoading
                      }
                    >
                      {isSendingDepartmentGuidance ? (
                        <Clock3 className="ml-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="ml-2 h-4 w-4" />
                      )}
                      {departmentGuidanceQuery.data ? ui("تحديث التوجيه") : ui("إرسال التوجيه")}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
          <Card className="border-primary/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-primary" />
                {editingTask ? ui("تعديل مهمة") : source ? "مسودة من المراسلات" : ui("إضافة مهمة")}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
                {source?<><a className="font-bold text-primary underline" href={"/quick-chat?c="+source+(messageId?"#message-"+messageId:"")} target="_blank" rel="noreferrer">فتح المحادثة الأصلية</a><p>اكتب ملخصًا مناسبًا لسجل المهام. محتوى المحادثة يبقى خاصًا.</p></>:editingTask?ownerName(editingTask):"تُسجّل المهمة باسم حسابك الحالي."}</div>
              <div>
                <Label>{ui("حالة المهمة")}</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                >
                  <option value="completed">{ui("منجزة")}</option>
                  <option value="in_progress">{ui("قيد التنفيذ")}</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <Label>{ui("عنوان المهمة")}</Label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={ui("مثال: إعداد التقرير اليومي للموقع")}
                  maxLength={200}
                />
              </div>
              <div>
                <Label>{ui("المدة بالدقائق (اختياري)")}</Label>
                <Input
                  type="number"
                  min="0"
                  max="1440"
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: e.target.value })}
                  placeholder="0"
                />
              </div>
              <div className="md:col-span-2">
                <Label>{ui("تفاصيل المهمة (اختياري)")}</Label>
                <Textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder={ui("اكتب وصفاً مختصراً لما تم إنجازه...")}
                />
              </div>
              <div className="md:col-span-2 flex justify-end gap-2">
                <Button variant="outline" onClick={resetForm}>{ui("تفريغ")}</Button>
                <Button onClick={() => void saveTask()} disabled={activeTasksQuery.isLoading}>
                  {activeTasksQuery.isLoading && <Loader2 className="w-4 h-4 ml-2 animate-spin" />}
                  {editingTask ? ui("حفظ التعديل") : ui("حفظ المهمة")}
                </Button>
              </div>
            </CardContent>
          </Card>
          {dueTemplates.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><ListChecks className="h-5 w-5" />{ui(" قائمة المهام المجدولة — ")}{selectedDate}</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {dueTemplates.map((t) => {
                  const done = activeTasks.some((task) => task.title === t.title && task.status === "completed");
                  return (
                    <div key={t.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                      <div>
                        <p className={`font-medium ${done ? "line-through text-muted-foreground" : ""}`}>{t.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {({ daily: "يومي", weekdays: "أيام العمل", weekly: "أسبوعي", monthly: "شهري", interval: "كل فترة" } as Record<string, string>)[t.recurrence_rule] ?? t.recurrence_rule}
                          {t.scheduled_time ? ` · ${String(t.scheduled_time).slice(0, 5)}` : ""}
                          {t.description ? ` · ${t.description}` : ""}
                        </p>
                      </div>
                      {done ? <Badge>{ui("منجزة")}</Badge> : <Button size="sm" onClick={() => void completeTemplate(t)}><CheckCircle2 className="ml-1 h-4 w-4" />{ui(" تم")}</Button>}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {activeTasksQuery.isSuccess && !!activeTasks.length && <Preview title="طباعة مهام اليوم">
                <OperationsPage title="كشف المهام اليومية" date={selectedDate} subject="المهام المعروضة" status="متابعة التنفيذ" metrics={[["المهام",stats.total],["منجزة",stats.completed],["قيد التنفيذ",stats.inProgress],["المدة · دقيقة",stats.minutes]]} signatures={["إعداد الكشف","مسؤول المتابعة"]}>
                  <Grid title="سجل العمل" columns={["الموظف","المهمة","الحالة","دقيقة"]} widths={[26,42,20,12]} rows={activeTasks.map(t=>[ownerName(t),t.title,t.status==="completed"?"منجزة":"قيد التنفيذ",t.duration_minutes])}/>
                </OperationsPage>
              </Preview>}
              <h2 className="text-xl font-semibold">{ui("مهام ")}{selectedDate}</h2>
              <Badge variant="outline">{activeTasks.length}{ui(" مهمة")}</Badge>
            </div>
            {activeTasksQuery.isLoading ? (
              <p className="text-muted-foreground">{ui("جارٍ تحميل المهام...")}</p>
            ) : activeTasksQuery.error ? (
              <p className="text-destructive">{ui("تعذر تحميل المهام: ")}{activeTasksQuery.error.message}
              </p>
            ) : activeTasks.length ? (
              <div className="space-y-3">{activeTasks.map((task) => renderTaskRow(task))}</div>
            ) : (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">{ui("لا توجد مهام مسجلة لهذا التاريخ. أضف أول مهمة من النموذج أعلاه.")}</CardContent>
              </Card>
            )}
          </section>
        </TabsContent>
        <TabsContent value="archive" className="space-y-5">
          <Card>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label>{ui("من تاريخ")}</Label>
                <Input
                  type="date"
                  max={today}
                  value={archiveFrom}
                  onChange={(e) => setArchiveFrom(e.target.value)}
                />
              </div>
              <div>
                <Label>{ui("إلى تاريخ")}</Label>
                <Input
                  type="date"
                  max={today}
                  value={archiveTo}
                  onChange={(e) => setArchiveTo(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button
                  variant="outline"
                  onClick={() => {
                    setArchiveFrom("");
                    setArchiveTo("");
                  }}
                >{ui("إظهار كل الأرشيف")}</Button>
              </div>
            </CardContent>
          </Card>
          {archiveQuery.isLoading ? (
            <p className="text-muted-foreground">{ui("جارٍ تحميل الأرشيف...")}</p>
          ) : archiveQuery.error ? (
            <p className="text-destructive">{ui("تعذر تحميل الأرشيف: ")}{archiveQuery.error.message}</p>
          ) : archivedTasks.length ? (
            <div className="space-y-3">
              {archivedTasks.map((task) => renderTaskRow(task, true))}
            </div>
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">{ui("لا توجد مهام مؤرشفة ضمن الفلتر.")}</CardContent>
            </Card>
          )}
        </TabsContent>
        <TabsContent value="guidance" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>{ui("التوجيهات الواردة")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {guidanceQuery.isLoading ? (
                <p className="text-muted-foreground">{ui("جارٍ تحميل التوجيهات...")}</p>
              ) : guidanceQuery.error ? (
                <p className="text-destructive">{ui("تعذر تحميل التوجيهات: ")}{guidanceQuery.error.message}
                </p>
              ) : (guidanceQuery.data ?? []).length ? (
                (guidanceQuery.data ?? []).map((note) => (
                  <div
                    key={note.id}
                    className={`rounded-xl border p-4 ${note.read_at ? "bg-card" : "border-primary/50 bg-primary/5"}`}
                  >
                    <button
                      type="button"
                      className="w-full text-right"
                      disabled={isAdmin}
                      onClick={() => void markGuidanceRead(note)}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <strong>{note.title}</strong>
                        {!note.read_at && <Badge>{ui("جديد")}</Badge>}
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                        {note.content}
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {note.guidance_date}
                        {isAdmin &&
                          (ui(" · المستلم: ") + (guidanceProfileById.get(note.target_user_id)?.full_name ?? note.target_user_id))}
                      </p>
                    </button>
                    {isAdmin && (
                      <div className="mt-3 flex justify-end border-t pt-3">
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => void deleteGuidance(note)}
                        >
                          <Trash2 className="ml-2 h-4 w-4" />{ui(" حذف التوجيه")}</Button>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="py-8 text-center text-muted-foreground">{ui("لا توجد توجيهات واردة.")}</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatCard({
  label,
  value,
  suffix = "",
  icon: Icon,
}: {
  label: string;
  value: number;
  suffix?: string;
  icon: typeof ListChecks;
}) {
  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
          <Icon className="w-5 h-5 text-primary" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{ui(label)}</p>
          <p className="text-2xl font-bold">
            {value.toLocaleString(displayLocale())}
            {suffix}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
