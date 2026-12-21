import type { TablesInsert } from "@/integrations/supabase/types";
import { MetricCard } from "@/components/MetricCard";
import { useDebouncedValue, useDirectorySearch } from "@/hooks/use-directory-search";
import { printReport, escapeHtml } from "@/lib/report-print";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { direction, ui } from "@/lib/ui-language";
import { formatErrorMessage } from "@/lib/error-message";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AlertTriangle, Boxes, Package, Warehouse as WarehouseIcon, Wrench } from "lucide-react";
import { toast } from "sonner";
import { todayInBaghdad } from "@/lib/date-time";
import * as XLSX from "xlsx";
import { FileDown, Printer } from "lucide-react";
import { MaterialRequestWorkflow } from "@/components/material-requests/MaterialRequestWorkflow";

export const Route = createFileRoute("/_authenticated/warehouses")({
  head: () => ({
    meta: [
      { title: ui("المخازن | EMAD_tc") },
      { name: "description", content: "إدارة المخازن والمواد والعدد والصرف للمواقع والجرد الدوري" },
      { property: "og:title", content: "المخازن | EMAD_tc" },
      {
        property: "og:description",
        content: "إدارة المخازن والمواد والعدد والصرف للمواقع والجرد الدوري",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WarehousesPage,
});

const MOVE_LABELS: Record<string, string> = {
  in: "إدخال",
  issue: "صرف لموقع",
  return: "مرتجع",
  transfer_out: "تحويل صادر",
  transfer_in: "تحويل وارد",
  adjust: "تسوية جرد",
  tool_out: "تسليم عدة",
  tool_back: "إرجاع عدة",
};
function printTable(title: string, columns: string[], rows: unknown[][], target?: Window) {
  const headings = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
  const body = rows
    .map((row) => "<tr>" + row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("") + "</tr>")
    .join("");
  if (
    !printReport(
      title,
      `<table><thead><tr>${headings}</tr></thead><tbody>${body}</tbody></table>`,
      target,
    )
  )
    toast.error(ui("تعذر فتح نافذة الطباعة"));
}

async function loadForPrint<T>(read: () => Promise<T>) {
  const target = window.open("about:blank", "_blank", "width=1100,height=800");
  if (!target) throw new Error(ui("تعذر فتح نافذة الطباعة"));
  target.opener = null;
  try {
    return { target, rows: await read() };
  } catch (error) {
    target.close();
    throw error;
  }
}

async function pages<T>(
  read: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const rows: T[] = [];
  for (;;) {
    const result = await read(rows.length, rows.length + 499);
    if (result.error) throw result.error;
    if (!result.data?.length) return rows;
    rows.push(...result.data);
  }
}

const money = (value: number) =>
  new Intl.NumberFormat("ar-IQ", {
    style: "currency",
    currency: "IQD",
    maximumFractionDigits: 2,
  }).format(value);
const kindLabel = (kind: string) =>
  ui(kind === "tool" ? "عدة" : kind === "consumable" ? "مستهلك" : "مادة");
const OUT_TYPES = ["issue", "transfer_out", "tool_out", "adjust_minus"];

const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function warehouseBalance(values: unknown, id: string) {
  if (!values || typeof values !== "object" || Array.isArray(values)) return "—";
  const value = (values as Record<string, unknown>)[id];
  return typeof value === "number" || typeof value === "string" ? value : 0;
}

function WarehousesPage() {
  const { user, roles, isAdmin, isHR, isCompanyManager } = useAuth();
  const canEdit =
    isAdmin ||
    isHR ||
    roles.some((r) => r === "data_entry" || r === "site_admin" || r === "warehouse_keeper");
  const canReceivePurchases = isAdmin || isCompanyManager || roles.includes("warehouse_keeper");
  const qc = useQueryClient();
  const today = todayInBaghdad();

  const [tab, setTab] = useState("stock");
  const [day, setDay] = useState(today);
  const [search, setSearch] = useState("");
  const [whFilter, setWhFilter] = useState("all");
  const [balancePage, setBalancePage] = useState(0);
  const balanceTerm = useDebouncedValue(search.trim());
  const readBalancePage = (start: number, end: number) =>
    supabase
      .rpc("warehouse_balance_report", {
        _warehouse_id: whFilter === "all" ? undefined : whFilter,
        _term: balanceTerm,
      })
      .order("name")
      .order("id")
      .range(start, end);
  const reportQ = useQuery({
    queryKey: ["wh-report", whFilter, balanceTerm, balancePage],
    enabled: tab === "stock",
    queryFn: async () => {
      const { data, error } = await readBalancePage(balancePage * 50, balancePage * 50 + 50);
      if (error) throw error;
      return data;
    },
  });
  const [employeeText, setEmployeeText] = useState("");
  const directory = useDirectorySearch(employeeText);
  const [returning, setReturning] = useState<{
    warehouse_id: string;
    item_id: string;
    employee_id: string;
    qty: number;
    full_name: string | null;
  } | null>(null);
  const [returnQty, setReturnQty] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(formatErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const whQ = useQuery({
    queryKey: ["wh-warehouses"],
    queryFn: () =>
      pages((a, b) =>
        supabase
          .from("warehouses")
          .select("*")
          .order("is_main", { ascending: false })
          .order("name")
          .order("id")
          .range(a, b),
      ),
  });
  const itemsQ = useQuery({
    queryKey: ["wh-items"],
    enabled: tab !== "stock",
    queryFn: () =>
      pages((a, b) =>
        supabase.from("warehouse_items").select("*").order("name").order("id").range(a, b),
      ),
  });
  const sitesQ = useQuery({
    queryKey: ["wh-sites"],
    enabled: tab === "move" || tab === "setup",
    queryFn: () =>
      pages((a, b) =>
        supabase.from("sites").select("id,name").order("name").order("id").range(a, b),
      ),
  });
  const balancesQ = useQuery({
    queryKey: ["wh-balances"],
    enabled: ["count", "move"].includes(tab),
    queryFn: () =>
      pages((a, b) =>
        supabase.rpc("warehouse_stock_balances").order("warehouse_id").order("item_id").range(a, b),
      ),
  });
  const custodyQ = useQuery({
    queryKey: ["wh-custody"],
    enabled: tab === "tools" || tab === "move",
    queryFn: () =>
      pages((a, b) =>
        supabase
          .rpc("warehouse_tool_custody")
          .order("warehouse_id")
          .order("employee_id")
          .order("item_id")
          .range(a, b),
      ),
  });
  const metricsQ = useQuery({
    queryKey: ["wh-metrics"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("warehouse_metrics").single();
      if (error) throw error;
      return data;
    },
  });
  const movesQ = useQuery({
    queryKey: ["wh-moves", day],
    enabled: tab === "move",
    queryFn: () =>
      pages((a, b) =>
        supabase
          .from("stock_movements")
          .select("*,employees(full_name,employee_no)")
          .eq("movement_date", day)
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      ),
  });
  const empsQ = useQuery({
    queryKey: ["wh-directory", directory.term],
    enabled: tab === "move" && !!directory.term && !directory.waiting,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("warehouse_employee_search", {
        _term: directory.term,
      });
      if (error) throw error;
      return data;
    },
  });
  const warehouses = whQ.data ?? [];
  const items = itemsQ.data ?? [];
  const moves = movesQ.data ?? [];
  const sites = sitesQ.data ?? [];
  const emps = directory.waiting ? [] : (empsQ.data ?? []);
  const toolsWithEmps = custodyQ.data ?? [];
  const itemById = new Map(items.map((i) => [i.id, i]));
  const whById = new Map(warehouses.map((w) => [w.id, w]));
  const siteById = new Map(sites.map((s) => [s.id, s.name]));
  const stock = useMemo(
    () => new Map(balancesQ.data?.map((b) => [`${b.warehouse_id}|${b.item_id}`, b.qty])),
    [balancesQ.data],
  );
  const qtyOf = (w: string, i: string) => stock.get(`${w}|${i}`) ?? 0;
  const exportSheet = (name: string, rows: Record<string, string | number>[]) => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), name.slice(0, 31));
    XLSX.writeFile(workbook, `${name}-${today}.xlsx`);
  };

  const refresh = () => {
    for (const key of ["wh-report", "wh-moves", "wh-metrics", "wh-custody", "wh-balances"])
      qc.invalidateQueries({ queryKey: [key] });
    qc.invalidateQueries({ queryKey: ["wh-items"] });
    qc.invalidateQueries({ queryKey: ["wh-warehouses"] });
  };

  // Movement form
  const [mv, setMv] = useState({
    type: "in",
    warehouse_id: "",
    item_id: "",
    qty: "",
    date: today,
    site_id: "",
    employee_id: "",
    to_wh: "",
    notes: "",
  });
  const saveMove = async () => {
    const qty = Number(mv.qty);
    if (!mv.warehouse_id || !mv.item_id || !(qty > 0))
      return toast.error(ui("اختر المخزن والصنف وأدخل كمية صحيحة"));
    if (mv.type === "issue" && !mv.site_id) return toast.error(ui("اختر الموقع المصروف له"));
    if (mv.type.startsWith("tool") && !mv.employee_id) return toast.error(ui("اختر الموظف"));
    if (mv.type === "transfer" && (!mv.to_wh || mv.to_wh === mv.warehouse_id))
      return toast.error(ui("اختر مخزن الوجهة"));
    if (
      (OUT_TYPES.includes(mv.type) || mv.type === "transfer") &&
      qtyOf(mv.warehouse_id, mv.item_id) < qty
    )
      return toast.error(
        ui("الرصيد غير كافٍ (المتوفر ") + qtyOf(mv.warehouse_id, mv.item_id) + ")",
      );
    const base = {
      item_id: mv.item_id,
      movement_date: mv.date,
      notes: mv.notes || null,
      created_by: user?.id,
    };
    const rows: TablesInsert<"stock_movements">[] =
      mv.type === "transfer"
        ? [
            {
              ...base,
              warehouse_id: mv.warehouse_id,
              movement_type: "transfer_out",
              qty_delta: -qty,
              related_warehouse_id: mv.to_wh,
            },
            {
              ...base,
              warehouse_id: mv.to_wh,
              movement_type: "transfer_in",
              qty_delta: qty,
              related_warehouse_id: mv.warehouse_id,
            },
          ]
        : [
            {
              ...base,
              warehouse_id: mv.warehouse_id,
              movement_type: mv.type.startsWith("adjust_") ? "adjust" : mv.type,
              qty_delta: OUT_TYPES.includes(mv.type) ? -qty : qty,
              site_id: ["issue", "return"].includes(mv.type) ? mv.site_id || null : null,
              employee_id: mv.type.startsWith("tool") ? mv.employee_id : null,
            },
          ];
    const { error } = await supabase.from("stock_movements").insert(rows);
    if (error) return toast.error(ui(formatErrorMessage(error)));
    toast.success(ui("تم تسجيل الحركة"));
    setMv({ ...mv, qty: "", notes: "" });
    refresh();
  };

  // Item / warehouse forms
  const [itemId, setItemId] = useState("");
  const [whId, setWhId] = useState("");
  const [it, setIt] = useState({
    name: "",
    code: "",
    kind: "material",
    unit: "قطعة",
    is_active: true,
    min_qty: "",
    unit_cost: "",
  });
  const saveItem = async () => {
    if (!it.name.trim()) return toast.error(ui("أدخل اسم الصنف"));
    if (Number(it.unit_cost) < 0 || Number(it.min_qty) < 0)
      return toast.error(ui("القيمة السالبة غير مسموحة"));
    const fields = {
      is_active: it.is_active,
      name: it.name.trim(),
      code: it.code || null,
      kind: it.kind,
      unit: it.unit || "قطعة",
      min_qty: Number(it.min_qty) || 0,
      unit_cost: Number(it.unit_cost) || 0,
    };
    const table = supabase.from("warehouse_items");
    const { error } = await (itemId ? table.update(fields).eq("id", itemId) : table.insert(fields));
    if (error) return toast.error(formatErrorMessage(error));
    setItemId("");
    toast.success(ui("تم حفظ الصنف"));
    setIt({
      is_active: true,
      name: "",
      code: "",
      kind: "material",
      unit: "قطعة",
      min_qty: "",
      unit_cost: "",
    });
    refresh();
  };
  const [wh, setWh] = useState({
    name: "",
    site_id: "",
    is_main: false,
    is_active: true,
    is_maintenance: false,
  });
  const saveWh = async () => {
    if (!wh.name.trim()) return toast.error(ui("أدخل اسم المخزن"));
    const fields = { ...wh, name: wh.name.trim(), site_id: wh.site_id || null };
    const table = supabase.from("warehouses");
    const { error } = await (whId ? table.update(fields).eq("id", whId) : table.insert(fields));
    if (error) return toast.error(ui(formatErrorMessage(error)));
    setWhId("");
    toast.success(ui("تم حفظ المخزن"));
    setWh({ name: "", site_id: "", is_main: false, is_active: true, is_maintenance: false });
    refresh();
  };

  // Daily report
  const dayMoves = moves;
  const issuesBySite = useMemo(() => {
    const m = new Map<string, { qty: number; cost: number; unknown: boolean; lines: string[] }>();
    for (const x of dayMoves.filter((d) => d.movement_type === "issue")) {
      const key = x.site_id ?? "";
      const item = itemById.get(x.item_id);
      const q = -Number(x.qty_delta);
      const cur = m.get(key) ?? { qty: 0, cost: 0, unknown: false, lines: [] };
      cur.qty += q;
      if (x.unit_cost == null) cur.unknown = true;
      else cur.cost += q * x.unit_cost;
      cur.lines.push(`${item?.name ?? "؟"} × ${q} ${item?.unit ?? ""}`);
      m.set(key, cur);
    }
    return [...m.entries()];
  }, [dayMoves, itemById]);

  // Stock count
  const [countWh, setCountWh] = useState("");
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [approved, setApproved] = useState<{ id: string; warehouse: string } | null>(null);
  const saveCount = async () => {
    if (!countWh) return toast.error(ui("اختر المخزن"));
    const lines = items
      .filter((i) => counted[i.id] !== undefined && counted[i.id] !== "")
      .map((i) => ({
        item_id: i.id,
        system_qty: qtyOf(countWh, i.id),
        counted_qty: Number(counted[i.id]),
      }));
    if (!lines.length) return toast.error(ui("أدخل العدد الفعلي لصنف واحد على الأقل"));
    const { data, error } = await supabase.rpc("post_stock_count", {
      _warehouse_id: countWh,
      _notes: "تسوية جرد",
      _lines: lines.map((l) => ({ item_id: l.item_id, actual_qty: l.counted_qty })),
    });
    if (error) return toast.error(formatErrorMessage(error));
    setApproved({ id: data, warehouse: countWh });
    toast.success(ui("تم اعتماد الجرد والتسوية"));
    setCounted({});
    refresh();
  };

  const shownWh = whFilter === "all" ? warehouses : warehouses.filter((w) => w.id === whFilter);
  const moveLine = (m: (typeof moves)[number]) => {
    const target = m.site_id
      ? siteById.get(m.site_id)
      : m.employee_id
        ? m.employees?.full_name
        : m.related_warehouse_id
          ? whById.get(m.related_warehouse_id)?.name
          : "";
    return target ?? "";
  };

  const visibleItems = reportQ.data?.slice(0, 50) ?? [];
  const exportBalances = async (print: boolean) => {
    const { rows, target } = print
      ? await loadForPrint(() => pages(readBalancePage))
      : { rows: await pages(readBalancePage), target: undefined };
    const records = rows.map((i) => ({
      الصنف: i.name,
      الكود: i.code ?? "",
      النوع: kindLabel(i.kind),
      ...Object.fromEntries(shownWh.map((w) => [w.name, warehouseBalance(i.by_warehouse, w.id)])),
      الرصيد: i.qty,
      الوحدة: i.unit,
      "سعر الوحدة": i.unit_cost,
      "القيمة الإجمالية": i.qty * i.unit_cost,
    }));
    if (print)
      printTable(
        "كشف الأرصدة · " + (whById.get(whFilter)?.name ?? "كل المخازن") + " · " + today + " · IQD",
        [
          "الصنف",
          "الكود",
          "النوع",
          ...shownWh.map((w) => w.name),
          "الرصيد",
          "الوحدة",
          "سعر الوحدة",
          "القيمة الإجمالية",
        ],
        rows.map((i) => [
          i.name,
          i.code,
          kindLabel(i.kind),
          ...shownWh.map((w) => warehouseBalance(i.by_warehouse, w.id)),
          i.qty,
          i.unit,
          money(i.unit_cost),
          money(i.qty * i.unit_cost),
        ]),
        target,
      );
    else exportSheet("أرصدة المخازن", records);
  };
  const dailyRows = dayMoves.map((m) => [
    m.movement_date,
    MOVE_LABELS[m.movement_type],
    whById.get(m.warehouse_id)?.name,
    itemById.get(m.item_id)?.name,
    m.qty_delta,
    moveLine(m),
    m.notes,
  ]);
  const dailyHeaders = ["التاريخ", "الحركة", "المخزن", "الصنف", "الكمية", "الجهة", "ملاحظات"];
  const metrics = metricsQ.data;
  const currentQueries = [
    whQ,
    ...(tab === "stock" ? [] : [itemsQ]),
    metricsQ,
    ...(["move", "count"].includes(tab) ? [balancesQ] : []),
    ...(tab === "move" ? [sitesQ, movesQ, custodyQ] : []),
    ...(tab === "tools" ? [custodyQ] : []),
    ...(tab === "setup" ? [sitesQ] : []),
  ];
  const failed = currentQueries.find((q) => q.error);
  return (
    <div dir={direction()} className="space-y-5">
      <h1 className="text-2xl font-bold">{ui("إدارة المخازن")}</h1>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          icon={WarehouseIcon}
          title={ui("قيمة المخزون التقديرية")}
          value={metrics ? money(metrics.stock_value) : "—"}
        />
        <MetricCard
          icon={AlertTriangle}
          tone="warning"
          title={ui("أصناف عند حد الطلب أو دونه")}
          value={metrics?.low_count ?? "—"}
        />
        <MetricCard
          icon={Wrench}
          title={ui("كمية العهد الفعالة")}
          value={metrics?.custody_qty ?? "—"}
        />
        <MetricCard
          icon={Package}
          title={ui("حركات آخر 30 يوماً")}
          value={metrics?.movement_count ?? "—"}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button variant="outline" onClick={() => setTab("setup")}>
            {ui("إدارة الأصناف والمخازن")}
          </Button>
        )}
        {canReceivePurchases && (
          <Button variant="outline" onClick={() => setTab("purchase-receipts")}>
            {ui("استلام المشتريات")}
          </Button>
        )}
      </div>
      {failed && (
        <p role="alert">
          {formatErrorMessage(failed.error)}{" "}
          <Button variant="outline" onClick={() => failed.refetch()}>
            {ui("إعادة المحاولة")}
          </Button>
        </p>
      )}
      <Tabs value={tab} onValueChange={setTab} dir={direction()}>
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="stock">{ui("أرصدة المخازن")}</TabsTrigger>
          <TabsTrigger value="move">{ui("سندات الحركة")}</TabsTrigger>
          <TabsTrigger value="tools">{ui("سجل العهد المخزنية")}</TabsTrigger>
          {canEdit && <TabsTrigger value="count">{ui("الجرد والتسويات")}</TabsTrigger>}
        </TabsList>
        {currentQueries.some((q) => q.isLoading) ? (
          <p role="status">{ui("جارٍ التحميل")}</p>
        ) : (
          !failed && (
            <>
              <TabsContent value="stock">
                <Card>
                  <CardHeader className="flex flex-wrap items-start gap-3">
                    <Input
                      aria-label="بحث الأصناف"
                      placeholder="بحث بالاسم أو الكود"
                      value={search}
                      onChange={(e) => {
                        setBalancePage(0);
                        setSearch(e.target.value);
                      }}
                    />
                    <Button
                      variant="outline"
                      disabled={busy || reportQ.isLoading}
                      onClick={() => submit(() => exportBalances(true))}
                    >
                      {ui("طباعة كشف الأرصدة")}
                    </Button>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">{ui("رصيد المخازن")}</CardTitle>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || reportQ.isLoading}
                        onClick={() => submit(() => exportBalances(false))}
                      >
                        <FileDown className="ml-2 h-4 w-4" /> Excel
                      </Button>
                    </div>
                    <select
                      className={sel + " max-w-60"}
                      value={whFilter}
                      onChange={(e) => {
                        setBalancePage(0);
                        setWhFilter(e.target.value);
                      }}
                    >
                      <option value="all">{ui("كل المخازن")}</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    {reportQ.isLoading ? (
                      <p role="status">{ui("جارٍ التحميل")}</p>
                    ) : reportQ.isError ? (
                      <p role="alert">
                        {formatErrorMessage(reportQ.error)}{" "}
                        <Button onClick={() => reportQ.refetch()}>{ui("إعادة المحاولة")}</Button>
                      </p>
                    ) : !visibleItems.length ? (
                      <Empty text={ui("لا توجد أصناف مطابقة.")} />
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{ui("الصنف")}</TableHead>
                            <TableHead>{ui("النوع")}</TableHead>
                            {shownWh.map((w) => (
                              <TableHead key={w.id}>{w.name}</TableHead>
                            ))}
                            <TableHead>{ui("الرصيد")}</TableHead>
                            <TableHead>{ui("سعر الوحدة")}</TableHead>
                            <TableHead>{ui("القيمة الإجمالية")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {visibleItems.map((i) => {
                            const total = i.qty;
                            const low = i.is_active && total <= Number(i.min_qty);
                            return (
                              <TableRow key={i.id}>
                                <TableCell className="font-medium">
                                  {i.name}{" "}
                                  <span className="text-xs text-muted-foreground">{i.code}</span>
                                </TableCell>
                                <TableCell>
                                  <Badge variant="outline">{kindLabel(i.kind)}</Badge>
                                </TableCell>
                                {shownWh.map((w) => (
                                  <TableCell key={w.id}>{warehouseBalance(i.by_warehouse, w.id)}</TableCell>
                                ))}
                                <TableCell
                                  className={low ? "font-bold text-destructive" : "font-bold"}
                                >
                                  {total} {i.unit}
                                  {low && " · عند حد الطلب"}
                                </TableCell>
                                <TableCell>{money(i.unit_cost)}</TableCell>
                                <TableCell>{money(i.unit_cost * total)}</TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    )}
                    <div className="mt-3 flex gap-3 items-center">
                      <Button
                        variant="outline"
                        disabled={!balancePage}
                        onClick={() => setBalancePage((p) => p - 1)}
                      >
                        السابق
                      </Button>
                      <span>{balancePage + 1}</span>
                      <Button
                        variant="outline"
                        disabled={(reportQ.data?.length ?? 0) <= 50}
                        onClick={() => setBalancePage((p) => p + 1)}
                      >
                        التالي
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="move" className="space-y-4">
                {canEdit && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">{ui("تسجيل حركة مخزنية")}</CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-3 sm:grid-cols-3">
                      <F label={ui("نوع الحركة")}>
                        <select
                          className={sel}
                          value={mv.type}
                          onChange={(e) =>
                            setMv({ ...mv, type: e.target.value, item_id: "", employee_id: "" })
                          }
                        >
                          <option value="in">{ui("إدخال (شراء/توريد)")}</option>
                          <option value="issue">{ui("صرف لموقع")}</option>
                          <option value="return">{ui("مرتجع من موقع")}</option>
                          <option value="adjust_plus">{ui("تسوية زيادة")}</option>
                          <option value="adjust_minus">{ui("تسوية نقص")}</option>
                          <option value="transfer">{ui("تحويل بين مخازن")}</option>
                          <option value="tool_out">{ui("تسليم عدة لموظف")}</option>
                          <option value="tool_back">{ui("إرجاع عدة من موظف")}</option>
                        </select>
                      </F>
                      <F label={mv.type === "transfer" ? ui("من مخزن") : ui("المخزن")}>
                        <select
                          className={sel}
                          value={mv.warehouse_id}
                          onChange={(e) =>
                            setMv({ ...mv, warehouse_id: e.target.value, item_id: "" })
                          }
                        >
                          <option value="">{ui("— اختر —")}</option>
                          {warehouses
                            .filter((w) => w.is_active)
                            .map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                        </select>
                      </F>
                      <F label={ui("الصنف")}>
                        <select
                          className={sel}
                          value={mv.item_id}
                          onChange={(e) => setMv({ ...mv, item_id: e.target.value })}
                        >
                          <option value="">{ui("— اختر —")}</option>
                          {items
                            .filter(
                              (i) =>
                                i.is_active &&
                                (!mv.type.startsWith("tool") || i.kind === "tool") &&
                                (mv.type !== "tool_back" ||
                                  toolsWithEmps.some(
                                    (t) =>
                                      t.item_id === i.id &&
                                      t.employee_id === mv.employee_id &&
                                      t.warehouse_id === mv.warehouse_id,
                                  )),
                            )
                            .map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.unit})
                              </option>
                            ))}
                        </select>
                        {mv.warehouse_id && mv.item_id && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {ui("المتوفر: ")}
                            {qtyOf(mv.warehouse_id, mv.item_id)}
                          </p>
                        )}
                      </F>
                      <F label={ui("الكمية")}>
                        <Input
                          type="number"
                          min="0"
                          value={mv.qty}
                          onChange={(e) => setMv({ ...mv, qty: e.target.value })}
                        />
                      </F>
                      <F label={ui("التاريخ")}>
                        <Input
                          type="date"
                          value={mv.date}
                          onChange={(e) => setMv({ ...mv, date: e.target.value })}
                        />
                      </F>
                      {(mv.type === "issue" || mv.type === "return") && (
                        <F label={ui("الموقع")}>
                          <select
                            className={sel}
                            value={mv.site_id}
                            onChange={(e) => setMv({ ...mv, site_id: e.target.value })}
                          >
                            <option value="">{ui("— اختر —")}</option>
                            {sites.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </F>
                      )}
                      {mv.type.startsWith("tool") && (
                        <F label={ui("الموظف")}>
                          <Input
                            value={employeeText}
                            placeholder="ابحث بالاسم أو الرقم الوظيفي"
                            onChange={(e) => {
                              setEmployeeText(e.target.value);
                              setMv({
                                ...mv,
                                employee_id: "",
                                item_id: mv.type === "tool_back" ? "" : mv.item_id,
                              });
                            }}
                          />
                          {empsQ.error && <p role="alert">{formatErrorMessage(empsQ.error)}</p>}
                          {directory.term &&
                            !directory.waiting &&
                            empsQ.isSuccess &&
                            !emps.length && <p>{ui("لا توجد نتائج")}</p>}
                          <select
                            className={sel}
                            value={mv.employee_id}
                            onChange={(e) =>
                              setMv({
                                ...mv,
                                employee_id: e.target.value,
                                item_id: mv.type === "tool_back" ? "" : mv.item_id,
                              })
                            }
                          >
                            <option value="">{ui("— اختر —")}</option>
                            {emps.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.full_name} · {e.employee_no}
                              </option>
                            ))}
                          </select>
                        </F>
                      )}
                      {mv.type === "transfer" && (
                        <F label={ui("إلى مخزن")}>
                          <select
                            className={sel}
                            value={mv.to_wh}
                            onChange={(e) => setMv({ ...mv, to_wh: e.target.value })}
                          >
                            <option value="">{ui("— اختر —")}</option>
                            {warehouses
                              .filter((w) => w.is_active && w.id !== mv.warehouse_id)
                              .map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.name}
                                </option>
                              ))}
                          </select>
                        </F>
                      )}
                      <F label={ui("ملاحظات")}>
                        <Input
                          value={mv.notes}
                          onChange={(e) => setMv({ ...mv, notes: e.target.value })}
                        />
                      </F>
                      <div className="sm:col-span-3">
                        <Button disabled={busy} onClick={() => submit(saveMove)}>
                          {ui("حفظ الحركة")}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Label>{ui("اليوم")}</Label>
                  <Input
                    type="date"
                    className="w-44"
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                  />
                  <Button
                    variant="outline"
                    onClick={() =>
                      exportSheet(
                        "حركات-يومية",
                        dayMoves.map((move) => ({
                          التاريخ: move.movement_date,
                          النوع: MOVE_LABELS[move.movement_type] ?? move.movement_type,
                          المخزن: whById.get(move.warehouse_id)?.name ?? "",
                          الصنف: itemById.get(move.item_id)?.name ?? "",
                          الكمية: Number(move.qty_delta),
                          الجهة: moveLine(move),
                          ملاحظات: move.notes ?? "",
                        })),
                      )
                    }
                  >
                    <FileDown className="ml-2 h-4 w-4" />
                    {ui(" تصدير اليوم")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => printTable("حركات المخازن · " + day, dailyHeaders, dailyRows)}
                  >
                    <Printer className="ml-2 h-4 w-4" />
                    {ui(" طباعة")}
                  </Button>
                </div>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{ui("المصروف للمواقع")}</CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {!issuesBySite.length ? (
                      <Empty text={ui("لا يوجد صرف للمواقع في هذا اليوم.")} />
                    ) : (
                      issuesBySite.map(([sid, v]) => (
                        <div key={sid} className="rounded-xl border p-3">
                          <div className="flex justify-between font-semibold">
                            <span>{siteById.get(sid) ?? ui("بدون موقع")}</span>
                            <span className="text-primary">
                              {v.unknown ? ui("الكلفة التاريخية غير مكتملة") : money(v.cost)}
                            </span>
                          </div>
                          <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                            {v.lines.map((l, i) => (
                              <li key={i}>{l}</li>
                            ))}
                          </ul>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {ui("كل حركات اليوم (")}
                      {dayMoves.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{ui("النوع")}</TableHead>
                          <TableHead>{ui("المخزن")}</TableHead>
                          <TableHead>{ui("الصنف")}</TableHead>
                          <TableHead>{ui("الكمية")}</TableHead>
                          <TableHead>{ui("الجهة")}</TableHead>
                          <TableHead>{ui("ملاحظات")}</TableHead>
                          <TableHead>{ui("السند")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dayMoves.map((m) => (
                          <TableRow key={m.id}>
                            <TableCell>
                              <Badge
                                variant={Number(m.qty_delta) < 0 ? "destructive" : "secondary"}
                              >
                                {MOVE_LABELS[m.movement_type] ?? m.movement_type}
                              </Badge>
                            </TableCell>
                            <TableCell>{whById.get(m.warehouse_id)?.name}</TableCell>
                            <TableCell>{itemById.get(m.item_id)?.name}</TableCell>
                            <TableCell dir="ltr" className="text-right">
                              {Number(m.qty_delta)}
                            </TableCell>
                            <TableCell>{moveLine(m)}</TableCell>
                            <TableCell className="text-xs">{m.notes}</TableCell>
                            <TableCell>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  printTable(
                                    "سند حركة · " + m.id,
                                    [...dailyHeaders, "سعر الوحدة"],
                                    [
                                      [
                                        m.movement_date,
                                        MOVE_LABELS[m.movement_type],
                                        whById.get(m.warehouse_id)?.name,
                                        itemById.get(m.item_id)?.name,
                                        m.qty_delta,
                                        moveLine(m),
                                        m.notes,
                                        m.unit_cost == null ? "غير مسجل" : money(m.unit_cost),
                                      ],
                                    ],
                                  )
                                }
                              >
                                {ui("طباعة السند")}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="tools">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {ui("العدد المسلّمة للموظفين حالياً")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {!toolsWithEmps.length ? (
                      <Empty text={ui("لا توجد عدد مسلّمة حالياً.")} />
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{ui("الموظف ورقمه")}</TableHead>
                            <TableHead>{ui("المخزن المسلّم")}</TableHead>
                            <TableHead>{ui("العدة")}</TableHead>
                            <TableHead>{ui("الكمية")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {toolsWithEmps.map((t) => (
                            <TableRow key={t.warehouse_id + t.employee_id + t.item_id}>
                              <TableCell>
                                {t.full_name} · {t.employee_no}
                              </TableCell>
                              <TableCell>{whById.get(t.warehouse_id)?.name}</TableCell>
                              <TableCell>{itemById.get(t.item_id)?.name}</TableCell>
                              <TableCell>{t.qty}</TableCell>
                              {canEdit && (
                                <TableCell>
                                  <Button
                                    variant="outline"
                                    onClick={() => {
                                      setReturning(t);
                                      setReturnQty(String(t.qty));
                                    }}
                                  >
                                    {ui("استلام العهدة")}
                                  </Button>
                                </TableCell>
                              )}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {canReceivePurchases && (
                <TabsContent value="purchase-receipts" className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">{ui("استلام طلبات المشتريات")}</CardTitle>
                      <p className="text-sm text-muted-foreground">
                        {ui(
                          "راجع دفعات الشراء الواردة، وثبّت الكميات التي وصلت فعلياً لإضافتها إلى المخزن وتوثيق وصل الاستلام.",
                        )}
                      </p>
                    </CardHeader>
                    <CardContent>
                      <MaterialRequestWorkflow stage="warehouse" />
                    </CardContent>
                  </Card>
                </TabsContent>
              )}

              {canEdit && (
                <TabsContent value="count">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">
                        {ui("جرد دوري — أدخل العدد الفعلي وسيُسوّى الفرق تلقائياً")}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <select
                        className={sel + " max-w-72"}
                        value={countWh}
                        onChange={(e) => {
                          setCountWh(e.target.value);
                          setCounted({});
                        }}
                      >
                        <option value="">{ui("— اختر المخزن —")}</option>
                        {warehouses
                          .filter((w) => w.is_active)
                          .map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                      </select>
                      {countWh && (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{ui("الصنف")}</TableHead>
                              <TableHead>{ui("رصيد النظام")}</TableHead>
                              <TableHead>{ui("العدد الفعلي")}</TableHead>
                              <TableHead>{ui("الفرق")}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {items
                              .filter((i) => i.is_active)
                              .map((i) => {
                                const sys = qtyOf(countWh, i.id);
                                const c = counted[i.id];
                                const diff = c === undefined || c === "" ? null : Number(c) - sys;
                                return (
                                  <TableRow key={i.id}>
                                    <TableCell>{i.name}</TableCell>
                                    <TableCell>{sys}</TableCell>
                                    <TableCell>
                                      <Input
                                        type="number"
                                        className="w-28"
                                        value={c ?? ""}
                                        onChange={(e) =>
                                          setCounted({ ...counted, [i.id]: e.target.value })
                                        }
                                      />
                                    </TableCell>
                                    <TableCell className={diff ? "font-bold text-destructive" : ""}>
                                      {diff ?? "—"}
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                          </TableBody>
                        </Table>
                      )}
                      <Button disabled={!countWh || busy} onClick={() => submit(saveCount)}>
                        {ui("اعتماد الجرد والتسوية")}
                      </Button>
                      <Button
                        variant="outline"
                        disabled={!countWh}
                        onClick={() =>
                          printTable(
                            "ورقة الجرد · " + whById.get(countWh)?.name + " · " + today,
                            ["الصنف", "الرصيد", "الفعلي", "الفرق"],
                            items
                              .filter((i) => i.is_active)
                              .map((i) => [
                                i.name,
                                qtyOf(countWh, i.id),
                                counted[i.id],
                                counted[i.id] ? Number(counted[i.id]) - qtyOf(countWh, i.id) : "",
                              ]),
                          )
                        }
                      >
                        {ui("طباعة ورقة الجرد")}
                      </Button>
                      {approved && (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            submit(async () => {
                              const { rows: lines, target } = await loadForPrint(() =>
                                pages((a, b) =>
                                  supabase
                                    .from("stock_count_lines")
                                    .select("item_id,system_qty,counted_qty")
                                    .eq("count_id", approved.id)
                                    .order("item_id")
                                    .range(a, b),
                                ),
                              );
                              printTable(
                                "جرد معتمد · " +
                                  approved.id +
                                  " · " +
                                  whById.get(approved.warehouse)?.name,
                                ["الصنف", "الرصيد وقت الاعتماد", "الفعلي", "التسوية"],
                                lines.map((l) => [
                                  itemById.get(l.item_id)?.name,
                                  l.system_qty,
                                  l.counted_qty,
                                  l.counted_qty - l.system_qty,
                                ]),
                                target,
                              );
                            })
                          }
                        >
                          {ui("طباعة آخر جرد معتمد")}
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>
              )}

              {canEdit && (
                <TabsContent value="setup" className="grid gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">{ui("إضافة صنف")}</CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-3 sm:grid-cols-2">
                      <F label="إضافة أو تعديل صنف">
                        <select
                          className={sel}
                          value={itemId}
                          onChange={(e) => {
                            setItemId(e.target.value);
                            const i = itemById.get(e.target.value);
                            setIt({
                              name: i?.name ?? "",
                              code: i?.code ?? "",
                              unit: i?.unit ?? "قطعة",
                              kind: i?.kind ?? "material",
                              min_qty: String(i?.min_qty ?? 0),
                              unit_cost: String(i?.unit_cost ?? 0),
                              is_active: i?.is_active ?? true,
                            });
                          }}
                        >
                          <option value="">صنف جديد</option>
                          {items.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} · {i.code}
                            </option>
                          ))}
                        </select>
                      </F>
                      <label>
                        <input
                          type="checkbox"
                          checked={it.is_active}
                          onChange={(e) => setIt({ ...it, is_active: e.target.checked })}
                        />{" "}
                        صنف فعّال
                      </label>
                      <F label={ui("الاسم")}>
                        <Input
                          value={it.name}
                          onChange={(e) => setIt({ ...it, name: e.target.value })}
                        />
                      </F>
                      <F label={ui("الرمز")}>
                        <Input
                          value={it.code}
                          onChange={(e) => setIt({ ...it, code: e.target.value })}
                        />
                      </F>
                      <F label={ui("النوع")}>
                        <select
                          className={sel}
                          value={it.kind}
                          onChange={(e) => setIt({ ...it, kind: e.target.value })}
                        >
                          <option value="material">{ui("مادة")}</option>
                          <option value="consumable">{ui("مستهلك")}</option>
                          <option value="tool">{ui("عدة / أداة")}</option>
                        </select>
                      </F>
                      <F label={ui("الوحدة")}>
                        <Input
                          value={it.unit}
                          onChange={(e) => setIt({ ...it, unit: e.target.value })}
                        />
                      </F>
                      <F label={ui("الحد الأدنى")}>
                        <Input
                          type="number"
                          value={it.min_qty}
                          onChange={(e) => setIt({ ...it, min_qty: e.target.value })}
                        />
                      </F>
                      <F label={ui("سعر الوحدة (د.ع)")}>
                        <Input
                          type="number"
                          value={it.unit_cost}
                          onChange={(e) => setIt({ ...it, unit_cost: e.target.value })}
                        />
                      </F>
                      <div className="sm:col-span-2">
                        <Button disabled={busy} onClick={() => submit(saveItem)}>
                          {ui("حفظ الصنف")}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">{ui("إضافة مخزن")}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <F label="إضافة أو تعديل مخزن">
                        <select
                          className={sel}
                          value={whId}
                          onChange={(e) => {
                            setWhId(e.target.value);
                            const w = whById.get(e.target.value);
                            setWh({
                              name: w?.name ?? "",
                              site_id: w?.site_id ?? "",
                              is_active: w?.is_active ?? true,
                              is_main: w?.is_main ?? false,
                              is_maintenance: w?.is_maintenance ?? false,
                            });
                          }}
                        >
                          <option value="">مخزن جديد</option>
                          {warehouses.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </F>
                      <label>
                        <input
                          type="checkbox"
                          checked={wh.is_active}
                          onChange={(e) => setWh({ ...wh, is_active: e.target.checked })}
                        />{" "}
                        مخزن فعّال
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={wh.is_maintenance}
                          onChange={(e) => setWh({ ...wh, is_maintenance: e.target.checked })}
                        />{" "}
                        مخزن صيانة
                      </label>
                      <F label={ui("اسم المخزن")}>
                        <Input
                          value={wh.name}
                          onChange={(e) => setWh({ ...wh, name: e.target.value })}
                        />
                      </F>
                      <F label={ui("الموقع المرتبط (اختياري)")}>
                        <select
                          className={sel}
                          value={wh.site_id}
                          onChange={(e) => setWh({ ...wh, site_id: e.target.value })}
                        >
                          <option value="">{ui("— بدون —")}</option>
                          {sites.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </F>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={wh.is_main}
                          onChange={(e) => setWh({ ...wh, is_main: e.target.checked })}
                        />{" "}
                        {ui("مخزن رئيسي")}
                      </label>
                      <Button disabled={busy} onClick={() => submit(saveWh)}>
                        {ui("حفظ المخزن")}
                      </Button>
                      <div className="flex flex-wrap gap-2 pt-2">
                        {warehouses.map((w) => (
                          <Badge key={w.id} variant={w.is_main ? "default" : "outline"}>
                            <Boxes className="ml-1 h-3 w-3" />
                            {w.name}
                            {w.site_id ? ` — ${siteById.get(w.site_id) ?? ""}` : ""}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
              )}
            </>
          )
        )}
      </Tabs>
      <Dialog
        open={!!returning}
        onOpenChange={(open) => {
          if (!open && !busy) setReturning(null);
        }}
      >
        <DialogContent dir={direction()}>
          <DialogTitle>{ui("استلام العهدة")}</DialogTitle>
          <DialogDescription>
            {returning?.full_name} · {whById.get(returning?.warehouse_id ?? "")?.name} ·{" "}
            {itemById.get(returning?.item_id ?? "")?.name} · {returning?.qty}
          </DialogDescription>
          <F label="الكمية المستلمة">
            <Input
              type="number"
              min="0"
              max={returning?.qty}
              value={returnQty}
              onChange={(e) => setReturnQty(e.target.value)}
            />
          </F>
          <Button
            disabled={
              busy || !returning || !(Number(returnQty) > 0 && Number(returnQty) <= returning.qty)
            }
            onClick={() =>
              submit(async () => {
                if (!returning) return;
                const { error } = await supabase.from("stock_movements").insert({
                  warehouse_id: returning.warehouse_id,
                  item_id: returning.item_id,
                  employee_id: returning.employee_id,
                  movement_type: "tool_back",
                  qty_delta: Number(returnQty),
                  movement_date: today,
                  created_by: user?.id,
                });
                if (error) throw error;
                setReturning(null);
                refresh();
                toast.success(ui("تم استلام العهدة"));
              })
            }
          >
            {ui("تأكيد الاستلام")}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 leading-6">
      <Label className="text-xs">{ui(label)}</Label>
      {children}
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return <p className="col-span-full py-6 text-center text-sm text-muted-foreground">{ui(text)}</p>;
}
