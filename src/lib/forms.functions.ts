import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const dayStatus = z.enum(["present", "absent", "leave", "holiday", "rest"]);

const createSchema = z.object({
  employee_id: z.string().uuid(),
  target_department_id: z.string().uuid().nullable().optional(),
  work_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  leave_end_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  leave_type_id: z.string().uuid().nullable().optional(),
  kind: z.enum(["attendance", "overtime", "leave", "early_exit"]),
  day_status: dayStatus.nullable().optional(),
  overtime_hours: z.number().min(0).max(24).default(0),
  check_in: z.string().nullable().optional(),
  check_out: z.string().nullable().optional(),
  reason: z.string().trim().min(3).max(1000),
});

const actSchema = z.object({
  form_id: z.string().uuid(),
  expected_status: z.string().min(1),
  expected_updated: z.string().datetime({ offset: true }),
  action: z.enum(["approve", "reject", "execute", "withdraw", "return"]),
  note: z.string().trim().max(500).nullable().optional(),
});

async function actorPowers(
  supabase: { from: (t: string) => any },
  userId: string,
): Promise<{
  admin: boolean;
  hr: boolean;
  dataEntry: boolean;
  manager: boolean;
  globalManager: boolean;
  managerDepartmentIds: string[];
  ceo: boolean;
  executor: boolean;
}> {
  const [{ data: appRoles }, { data: formRoles }, { data: managedDepartments }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.from("form_role_assignments").select("role").eq("user_id", userId),
    supabase.from("department_managers").select("department_id").eq("user_id", userId),
  ]);
  const a = (appRoles ?? []).map((r: { role: string }) => r.role);
  const f = (formRoles ?? []).map((r: { role: string }) => r.role);
  const admin = a.includes("admin");
  const hr = admin || a.includes("hr");
  const dataEntry = a.includes("data_entry");
  const globalManager = hr;
  const managerDepartmentIds = (managedDepartments ?? []).map((row: { department_id: string }) => row.department_id);
  return {
    admin,
    hr,
    dataEntry,
    manager: globalManager || ((a.includes("department_manager") || f.includes("dept_manager")) && managerDepartmentIds.length > 0),
    globalManager,
    managerDepartmentIds,
    ceo: hr || f.includes("ceo"),
    executor: admin || hr || a.includes("data_entry") || f.includes("executor"),
  };
}

export const createForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => createSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: authorized, error: authorizationError } = await supabase.rpc(
      "can_submit_employee_form",
      { p_employee: data.employee_id, p_kind: data.kind },
    );
    if (authorizationError) throw new Error(authorizationError.message);
    if (!authorized) throw new Response("غير مصرح بتقديم استمارة لهذا الموظف", { status: 403 });
    const { data: callerEmployeeId, error: identityError } = await supabase.rpc("current_employee_id");
    if (identityError) throw new Error(identityError.message);
    const { data: emp, error: empError } = await supabase
      .from("employees")
      .select("id, department_id")
      .eq("id", data.employee_id)
      .maybeSingle();
    if (empError) throw new Error(empError.message);
    if (!emp) throw new Error("الموظف غير موجود");
    const isOwnRequest = callerEmployeeId === data.employee_id;
    const baghdadParts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date());
    const part = (type: string) => baghdadParts.find((item) => item.type === type)?.value ?? "00";
    const nowDate = `${part("year")}-${part("month")}-${part("day")}`;
    const nowMinutes = Number(part("hour")) * 60 + Number(part("minute"));
    let selfOvertimeHours = data.overtime_hours;
    if (data.kind === "early_exit") {
      if (!isOwnRequest || data.work_date !== nowDate) {
        throw new Error("يمكنك تقديم طلب خروج مبكر لنفسك ولليوم الحالي فقط");
      }
      const { data: settings, error: settingsError } = await (supabase as any)
        .from("self_attendance_settings")
        .select("latest_check_out_time")
        .eq("id", true)
        .maybeSingle();
      if (settingsError) throw new Error(settingsError.message);
      const endTime = settings?.latest_check_out_time as string | null;
      if (!endTime) throw new Error("لم تحدد الإدارة وقت نهاية الدوام بعد");
      const [endHour, endMinute] = endTime.split(":").map(Number);
      if (nowMinutes >= endHour * 60 + endMinute) {
        throw new Error("انتهى وقت الدوام؛ لم يعد طلب الخروج المبكر متاحاً");
      }
      const dayStart = `${nowDate}T00:00:00+03:00`;
      const dayEnd = `${nowDate}T23:59:59+03:00`;
      const { data: checkIn, error: attendanceError } = await supabase
        .from("attendance_logs")
        .select("id")
        .eq("employee_id", data.employee_id)
        .gte("verify_time", dayStart)
        .lt("verify_time", dayEnd)
        .or("self_event_type.eq.check_in,verify_type.eq.0")
        .limit(1);
      if (attendanceError) throw new Error(attendanceError.message);
      if (!checkIn?.length) throw new Error("سجّل حضورك أولاً قبل طلب الخروج المبكر");
    }
    if (data.kind === "overtime" && isOwnRequest) {
      if (data.work_date !== nowDate) throw new Error("طلب الوقت الإضافي الذاتي متاح لليوم الحالي فقط");
      const { data: settings, error: settingsError } = await (supabase as any)
        .from("self_attendance_settings")
        .select("latest_check_out_time")
        .eq("id", true)
        .maybeSingle();
      if (settingsError) throw new Error(settingsError.message);
      const endTime = settings?.latest_check_out_time as string | null;
      if (!endTime) throw new Error("لم تحدد الإدارة وقت نهاية الدوام؛ لا يمكن تسجيل وقت إضافي");
      const [endHour, endMinute] = endTime.split(":").map(Number);
      const elapsedMinutes = nowMinutes - (endHour * 60 + endMinute);
      if (elapsedMinutes < 30) throw new Error("لا يمكن تسجيل الوقت الإضافي إلا بعد انتهاء الدوام بنصف ساعة على الأقل");
      const dayStart = `${nowDate}T00:00:00+03:00`;
      const dayEnd = `${nowDate}T23:59:59+03:00`;
      const { data: checkIn, error: attendanceError } = await supabase
        .from("attendance_logs")
        .select("id")
        .eq("employee_id", data.employee_id)
        .gte("verify_time", dayStart)
        .lt("verify_time", dayEnd)
        .or("self_event_type.eq.check_in,verify_type.eq.0")
        .limit(1);
      if (attendanceError) throw new Error(attendanceError.message);
      if (!checkIn?.length) throw new Error("سجّل حضورك أولاً قبل طلب الوقت الإضافي");
      selfOvertimeHours = Math.floor(elapsedMinutes / 30) / 2;
    }
    if (isOwnRequest && (data.kind === "early_exit" || data.kind === "overtime")) {
      const { data: existingRequest, error: existingRequestError } = await (supabase as any)
        .from("forms")
        .select("id")
        .eq("employee_id", data.employee_id)
        .eq("work_date", data.work_date)
        .eq("kind", data.kind)
        .neq("status", "rejected")
        .limit(1);
      if (existingRequestError) throw new Error(existingRequestError.message);
      if (existingRequest?.length) {
        throw new Error(data.kind === "early_exit"
          ? "لديك طلب خروج مبكر غير مرفوض لهذا اليوم"
          : "لديك طلب وقت إضافي غير مرفوض لهذا اليوم");
      }
    }
    const leaveEndDate =
      data.kind === "leave" ? (data.leave_end_date ?? data.work_date) : data.work_date;
    let leaveTypeId: string | null = null;
    let leaveDays = 0;
    if (data.kind === "leave") {
      if (leaveEndDate < data.work_date) throw new Error("تاريخ نهاية الإجازة يسبق تاريخ بدايتها");
      const typeQuery = await (supabase as any)
        .from("leave_types")
        .select("id, is_active, count_non_working_days")
        .eq(data.leave_type_id ? "id" : "code", data.leave_type_id ?? "annual")
        .maybeSingle();
      if (typeQuery.error) throw new Error(typeQuery.error.message);
      if (!typeQuery.data || !typeQuery.data.is_active) throw new Error("نوع الإجازة غير متاح للطلبات الجديدة");
      leaveTypeId = typeQuery.data.id;
      const { data: dates, error: datesError } = await (supabase as any).rpc("leave_work_dates", {
        _employee_id: data.employee_id,
        _start_date: data.work_date,
        _end_date: leaveEndDate,
        _count_non_working_days: typeQuery.data.count_non_working_days,
      });
      if (datesError) throw new Error(datesError.message);
      leaveDays = dates?.length ?? 0;
      if (!leaveDays) throw new Error("لا توجد أيام دوام ضمن الفترة المحددة");
    }

    const { data: form, error } = await (supabase as any)
      .from("forms")
      .insert({
        employee_id: data.employee_id,
        department_id: emp.department_id,
        target_department_id: data.target_department_id ?? null,
        work_date: data.work_date,
        leave_end_date: data.kind === "leave" ? leaveEndDate : null,
        leave_days: leaveDays,
        leave_type_id: leaveTypeId,
        kind: data.kind,
        day_status:
          data.day_status ??
          (data.kind === "leave" ? "leave" : data.kind === "attendance" ? "present" : null),
        overtime_hours: data.kind === "overtime" ? selfOvertimeHours : 0,
        check_in: data.check_in || null,
        check_out: data.kind === "early_exit"
          ? `${part("hour")}:${part("minute")}`
          : data.check_out || null,
        print_layout: "classic",
        reason: data.reason,
        status: "pending_manager",
        created_by: userId,
      })
      .select("id, form_no")
      .single();
    if (error) throw new Error(error.message);

    return form;
  });

export const actOnForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => actSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: status, error } = await (context.supabase as any).rpc("decide_employee_form", {
      p_id: data.form_id,
      p_updated: data.expected_updated,
      p_stage: data.expected_status,
      p_action: data.action,
      p_note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    return { status: status as string };
  });

export const getMyFormPowers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [powers, identity] = await Promise.all([
      actorPowers(context.supabase, context.userId),
      context.supabase.rpc("current_employee_id"),
    ]);
    if (identity.error) throw new Error(identity.error.message);
    return { ...powers, employeeId: identity.data };
  });

