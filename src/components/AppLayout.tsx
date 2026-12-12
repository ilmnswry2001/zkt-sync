import { canUseStaffDispatch } from "@/lib/staff-dispatch";
import { direction, ui } from "@/lib/ui-language";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { GuideNavigation } from "@/lib/guide-navigation";
import { readWorkspaceName } from "@/lib/workspace-name";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users,
  UsersRound,
  Fingerprint,
  Building2,
  Upload,
  ClockIcon,
  FileBox,
  LogOut,
  CalendarDays,
  CalendarRange,
  MapPinned,
  Wallet,
  Truck,
  Wrench,
  FileSignature,
  FileWarning,
  Fuel,
  Settings2,
  Award,
  Menu,
  X,
  ClipboardCheck,
  UserCog,
  UserPlus,
  UserCircle2,
  Smartphone,
  Boxes,
  ShoppingCart,
  ClipboardList,
  ListChecks,
  CalendarCheck2,
  Moon,
  Sun,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Network,
  ShieldAlert,
  Radar,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useOperationalAlerts } from "@/hooks/use-operational-alerts";
import { supabase } from "@/integrations/supabase/client";
import { NavigationCustomizer } from "@/components/NavigationCustomizer";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const nav = [
  { to: "/dashboard", label: "لوحة التحكم", icon: LayoutDashboard, access: "executive" },
  { to: "/command-center", label: "مركز العمليات", icon: Radar, access: "command" },
  { to: "/attendance", label: "التقارير اليومية", icon: ClockIcon },
  { to: "/staff-dispatch", label: "تنسيق الكوادر", icon: UsersRound },
  { to: "/shift-schedules", label: "جداول الورديات", icon: CalendarDays, access: "hr" },
  { to: "/tasks", label: "مهامي اليومية", icon: ClipboardCheck },
  { to: "/self-attendance", label: "الحضور الذاتي", icon: Smartphone },
  { to: "/work-center", label: "مركز العمل", icon: ListChecks },
  { to: "/leaves", label: "إدارة الإجازات", icon: CalendarCheck2, access: "leave" },
  { to: "/team-follow-up", label: "متابعة الفريق", icon: Users },
  { to: "/projects", label: "تكلفة المشاريع", icon: Wallet, access: "hr" },
  { to: "/monthly", label: "التقرير الشهري", icon: CalendarDays },
  { to: "/attendance-forms", label: "استمارات الحضور والإضافي", icon: FileSignature },
  { to: "/forms", label: "مركز النماذج", icon: FileSignature },
  { to: "/certifications", label: "الشهادات والدورات", icon: Award, access: "hr" },
  { to: "/penalties", label: "العقوبات والتغييب", icon: FileWarning },
  { to: "/employees", label: "الموظفون", icon: Users },
  { to: "/hiring-requests", label: "طلبات التعيين", icon: UserPlus, access: "hr" },
  { to: "/departments", label: "الأقسام", icon: Building2 },
  { to: "/planning", label: "الخطط", icon: ClipboardList, access: "planning" },
  { to: "/requests", label: "الطلبات", icon: ClipboardList, access: "requests" },
  { to: "/procurement", label: "المشتريات", icon: ShoppingCart, access: "procurement" },
  { to: "/sites", label: "المواقع", icon: MapPinned, access: "planning" },
  { to: "/wages", label: "الأجور", icon: Wallet, access: "finance" },
  { to: "/payroll", label: "الرواتب", icon: Wallet, access: "finance" },
  { to: "/advances", label: "السلف", icon: Wallet, access: "finance" },
  { to: "/vehicle-tracking", label: "تتبع المركبات", icon: MapPinned },
  { to: "/vehicles", label: "المركبات", icon: Truck, access: "hr" },
  { to: "/fuel", label: "إدارة الوقود", icon: Fuel, access: "hr" },
  { to: "/maintenance", label: "الصيانة", icon: Wrench, access: "maintenance" },
  { to: "/warehouses", label: "المخازن", icon: Boxes },
  { to: "/devices", label: "الأجهزة", icon: Fingerprint },
  { to: "/mobile-sync", label: "سحب البصمة بالهاتف", icon: Smartphone, access: "mobileSync" },
  { to: "/upload", label: "رفع ملفات البصمة", icon: Upload },
  { to: "/files", label: "سجل الملفات", icon: FileBox },
  { to: "/safety", label: "السلامة والبلاغات", icon: ShieldAlert },
  { to: "/settings", label: "الإعدادات", icon: Settings2, access: "admin" },
  { to: "/accounts", label: "الحسابات والصلاحيات", icon: UserCog, access: "admin" },
  { to: "/system-map", label: "خريطة النظام", icon: Network },
] as const;

export const SECTION_OPTIONS = nav.map(({ to, label }) => ({ to, label }));

type NavItem = (typeof nav)[number];

const NAV_GROUPS = [
  {
    key: "home",
    label: "العمليات والتشغيل الميداني",
    icon: Radar,
    tos: [
      "/dashboard",
      "/command-center",
      "/attendance",
      "/staff-dispatch",
      "/self-attendance",
      "/shift-schedules",
      "/tasks",
      "/work-center",
      "/team-follow-up",
      "/monthly",
    ],
  },
  {
    key: "hr",
    label: "الموارد البشرية",
    icon: Users,
    tos: ["/employees", "/hiring-requests", "/departments", "/leaves", "/penalties", "/attendance-forms", "/forms", "/certifications"],
  },
  { key: "tracking", label: "المتابعة", icon: MapPinned, tos: ["/vehicle-tracking"] },
  {
    key: "vehicles",
    label: "الأسطول والآليات",
    icon: Truck,
    tos: ["/vehicles", "/fuel", "/maintenance", "/safety"],
  },
  {
    key: "finance",
    label: "المالية والمشاريع",
    icon: Wallet,
    tos: ["/payroll", "/advances", "/wages", "/projects", "/procurement", "/sites", "/planning", "/requests"],
  },
  {
    key: "inventory",
    label: "المخازن والأجهزة",
    icon: Boxes,
    tos: ["/warehouses", "/devices", "/mobile-sync", "/upload", "/files"],
  },
  {
    key: "settings",
    label: "الإدارة والمنظومة",
    icon: Settings2,
    tos: ["/settings", "/accounts", "/system-map"],
  },
] as const;

const EMPTY_NAV_CONFIG = {
  labels: {} as Record<string, string>,
  assignments: {} as Record<string, string>,
};

export function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const {
    user,
    profileName,
    roles,
    isAdmin,
    isHR,
    isCompanyManager,
    isMaintenanceStaff,
    signOut,
    canAccessSection,
    allowedSections,
    permissionsLoading,
    permissionError,
  } = useAuth();
  const navigate = useNavigate();
  const accountManagement = useQuery({
    queryKey: ["can-manage-accounts", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("can_manage_accounts" as never);
      return !error && data === true;
    },
  });
  const planningMembership = useQuery({
    queryKey: ["planning-department-membership", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data } = await supabase.rpc("is_planning_department_member" as never);
      return data === true;
    },
  });
  const operationalAlertsQuery = useOperationalAlerts();
  const operationalAlerts = operationalAlertsQuery.data?.recent ?? [];
  const alertCount = operationalAlertsQuery.data?.count ?? 0;
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [hasLinkedEmployee, setHasLinkedEmployee] = useState(false);
  useEffect(() => {
    let current = true;
    if (!user?.email) {
      setHasLinkedEmployee(false);
      return () => {
        current = false;
      };
    }
    const email = user.email.replace(/[\\%_]/g, "\\$&");
    supabase
      .from("employees")
      .select("id, email")
      .eq("status", "active")
      .ilike("email", email)
      .limit(2)
      .then(({ data, error }) => {
        if (!current) return;
        setHasLinkedEmployee(
          !error &&
            (data ?? []).filter(
              (employee) => employee.email?.toLowerCase() === user.email!.toLowerCase(),
            ).length === 1,
        );
      });
    return () => {
      current = false;
    };
  }, [user?.email]);
  const canViewOperationalAlerts =
    isAdmin || isHR || isCompanyManager || roles.includes("department_manager");
  const blocked =
    !permissionsLoading &&
    !!allowedSections &&
    pathname !== "/profile" && pathname !== "/system-map" && pathname !== "/project-plans" &&
    !(pathname === "/accounts" && (accountManagement.data || accountManagement.isPending)) &&
    !((planningMembership.data || planningMembership.isPending) && (pathname === "/planning" || pathname === "/projects")) &&
    !allowedSections.some(
      (p) =>
        pathname === p ||
        pathname.startsWith(p + "/") ||
        (p === "/planning" && pathname === "/project-plans") ||
        (p === "/forms" && pathname === "/attendance-forms") ||
        (p === "/certifications" && pathname === "/form-center"),
    );
  useEffect(() => {
    if (blocked && pathname === "/planning") void navigate({ to: "/project-plans" });
    else if (blocked && allowedSections?.[0]) void navigate({ to: allowedSections[0] as any });
  }, [blocked, allowedSections, navigate, pathname]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<"light" | "dark">("light");
  const [workspaceName, setWorkspaceName] = useState("EMAD_tc");
  const [isEditingWorkspaceName, setIsEditingWorkspaceName] = useState(false);
  useEffect(() => {
    const savedSidebar = window.localStorage.getItem("zkt-sidebar-collapsed-v2");
    setSidebarCollapsed(savedSidebar === "true");
    setWorkspaceName(readWorkspaceName());
    const savedTheme = window.localStorage.getItem("zkt-theme");
    const theme = savedTheme === "dark" ? "dark" : "light";
    document.documentElement.classList.toggle("dark", theme === "dark");
    setThemeMode(theme);
  }, []);
  const toggleTheme = () => {
    const next = themeMode === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem("zkt-theme", next);
    setThemeMode(next);
  };
  const saveWorkspaceName = () => {
    const nextName = workspaceName.trim() || "EMAD_tc";
    setWorkspaceName(nextName);
    window.localStorage.setItem("zkt-workspace-name", nextName);
    setIsEditingWorkspaceName(false);
  };
  const toggleSidebar = () => {
    setSidebarCollapsed((collapsed) => {
      const next = !collapsed;
      window.localStorage.setItem("zkt-sidebar-collapsed-v2", String(next));
      window.localStorage.removeItem("zkt-sidebar-hidden");
      return next;
    });
  };

  const currentPage = nav.find(
    (item) =>
      pathname === item.to ||
      pathname.startsWith(item.to + "/") ||
      (item.to === "/planning" && pathname === "/project-plans"),
  );
  const visibleNav = nav.filter((item) => {
    if (item.to === "/accounts") return accountManagement.data === true;
    if (item.to === "/planning" && user) return true;
    if (item.to === "/projects" && planningMembership.data) return true;
    if (item.to === "/vehicle-tracking" && !roles.some((r) => ["admin", "hr", "site_admin", "security_guard"].includes(r))) return false;
    if (item.to === "/staff-dispatch" && !canUseStaffDispatch(roles)) return false;
    if (item.to !== "/system-map" && !canAccessSection(item.to) && !(item.to === "/attendance-forms" && canAccessSection("/forms"))) return false;
    if ("access" in item && item.access === "admin" && !isAdmin) return false;
    if ("access" in item && item.access === "mobileSync" && !roles.some((role) => ["admin", "hr", "supervisor", "site_admin"].includes(role))) return false;
    if ("access" in item && item.access === "hr" && !isHR) return false;
    if (
      "access" in item &&
      item.access === "leave" &&
      !isAdmin &&
      !isHR &&
      !isCompanyManager &&
      !roles.some((role) => ["department_manager", "data_entry"].includes(role)) &&
      !hasLinkedEmployee
    )
      return false;
    if ("access" in item && item.access === "finance" && !isAdmin && !isHR && !isCompanyManager && !roles.includes("accountant"))
      return false;
    if ("access" in item && item.access === "executive" && !isAdmin && !isCompanyManager)
      return false;
    if (
      "access" in item &&
      item.access === "command" &&
      !isAdmin &&
      !isHR &&
      !isCompanyManager &&
      !roles.some((role) => ["supervisor", "data_entry"].includes(role))
    )
      return false;
    if (
      "access" in item &&
      item.access === "planning" &&
      !isAdmin &&
      !isHR &&
      !isCompanyManager &&
      !roles.some((role) =>
        ["supervisor", "department_manager", "planning_officer", "engineer", "site_admin"].includes(
          role,
        ),
      )
    )
      return false;
    if (
      "access" in item &&
      item.access === "procurement" &&
      !isAdmin &&
      !isCompanyManager &&
      !roles.includes("procurement_officer")
    )
      return false;
    if (
      "access" in item &&
      item.access === "requests" &&
      !isAdmin &&
      !isHR &&
      !isCompanyManager &&
      !roles.some((role) =>
        [
          "supervisor",
          "department_manager",
          "engineer",
          "site_admin",
          "planning_officer",
          "warehouse_keeper",
          "procurement_officer",
        ].includes(role),
      )
    )
      return false;
    if ("access" in item && item.access === "maintenance" && !isMaintenanceStaff) return false;
    return true;
  });
  const navSettingsQuery = useQuery({
    queryKey: ["navigation-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("navigation_settings")
        .select("labels, assignments")
        .eq("id", "default")
        .maybeSingle();
      if (error) throw error;
      return (data ?? EMPTY_NAV_CONFIG) as {
        labels: Record<string, string>;
        assignments: Record<string, string>;
      };
    },
  });
  const navConfig = navSettingsQuery.data ?? EMPTY_NAV_CONFIG;
  const navLabels = navConfig.labels ?? EMPTY_NAV_CONFIG.labels;
  const navAssignments = navConfig.assignments ?? EMPTY_NAV_CONFIG.assignments;
  const baseGroupKeyByTo = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of NAV_GROUPS) for (const to of group.tos) map.set(to, group.key);
    return map;
  }, []);
  const resolveGroupKey = useCallback(
    (to: string) => {
      const assigned = navAssignments[to];
      const legacyGroupKeys: Record<string, string> = {
        attendance: "home",
        tasks: "home",
        maintenance: "vehicles",
        safety: "vehicles",
        projects: "finance",
        procurement: "finance",
      };
      const normalizedAssignment = assigned ? legacyGroupKeys[assigned] ?? assigned : "";
      if (NAV_GROUPS.some((group) => group.key === normalizedAssignment))
        return normalizedAssignment;
      return baseGroupKeyByTo.get(to) ?? "";
    },
    [navAssignments, baseGroupKeyByTo],
  );
  const mergedGroups = NAV_GROUPS.map((group) => ({
    key: group.key,
    label: navLabels[group.key]?.trim() || group.label,
    icon: group.icon,
    items: visibleNav.filter((item) => resolveGroupKey(item.to) === group.key),
  })).filter((group) => group.items.length > 0);

  const [openGroups, setOpenGroups] = useState<string[]>(() => {
    const defaultGroups = NAV_GROUPS.slice(0, 2).map((group) => group.key);
    if (typeof window === "undefined") return defaultGroups;
    try {
      const saved = window.localStorage.getItem("zkt-nav-groups-v2");
      const parsed = saved ? JSON.parse(saved) : null;
      if (!Array.isArray(parsed)) return defaultGroups;
      const legacyGroupKeys: Record<string, string> = {
        attendance: "home",
        tasks: "home",
        maintenance: "vehicles",
        safety: "vehicles",
        projects: "finance",
        procurement: "finance",
      };
      return [...new Set(
        parsed
          .filter((value): value is string => typeof value === "string")
          .map((key) => legacyGroupKeys[key] ?? key),
      )];
    } catch {
      return defaultGroups;
    }
  });
  useEffect(() => {
    const activeItem = nav.find(
      (item) => pathname === item.to || pathname.startsWith(item.to + "/"),
    );
    if (!activeItem) return;
    const groupKey = resolveGroupKey(activeItem.to);
    if (!groupKey) return;
    setOpenGroups((current) => {
      if (current.includes(groupKey)) return current;
      const next = [...current, groupKey];
      window.localStorage.setItem("zkt-nav-groups-v2", JSON.stringify(next));
      return next;
    });
  }, [pathname, resolveGroupKey]);
  const toggleGroup = (key: string) => {
    setOpenGroups((current) => {
      const next = current.includes(key)
        ? current.filter((value) => value !== key)
        : [...current, key];
      window.localStorage.setItem("zkt-nav-groups-v2", JSON.stringify(next));
      return next;
    });
  };
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [navSearch, setNavSearch] = useState("");
  const navSearchRef = useRef<HTMLInputElement>(null);
  const dir = direction();
  const normalizedNavSearch = navSearch.trim().toLowerCase();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (sidebarCollapsed && window.innerWidth >= 768) {
          setSidebarCollapsed(false);
          window.localStorage.setItem("zkt-sidebar-collapsed-v2", "false");
        }
        window.setTimeout(() => navSearchRef.current?.focus(), 40);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarCollapsed]);

  const filteredGroups = useMemo(() => {
    if (!normalizedNavSearch) return mergedGroups;
    return mergedGroups
      .map((group) => {
        const groupMatches = ui(group.label).toLowerCase().includes(normalizedNavSearch);
        const items = groupMatches
          ? group.items
          : group.items.filter((item) => ui(item.label).toLowerCase().includes(normalizedNavSearch));
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  }, [mergedGroups, normalizedNavSearch]);

  const activeGroup = useMemo(
    () =>
      mergedGroups.find((group) =>
        group.items.some((item) => pathname === item.to || pathname.startsWith(item.to + "/")),
      ),
    [mergedGroups, pathname],
  );

  const displayUserName = profileName || user?.user_metadata?.full_name || ui("حسابي");
  const userInitial = displayUserName.trim().charAt(0) || "م";
  const delayByTo = new Map<string, number>(
    visibleNav.map((item, index): [string, number] => [item.to, index * 24]),
  );
  const editorItems = useMemo(
    () =>
      nav.map((item: NavItem) => ({
        to: item.to,
        label: item.label,
        groupKey: resolveGroupKey(item.to) || NAV_GROUPS[0].key,
      })),
    [resolveGroupKey],
  );
  return (
    <div dir={dir} className="app-shell flex min-h-screen bg-background">
      <button
        aria-label={ui("إغلاق القائمة")}
        aria-hidden={!mobileSidebarOpen}
        tabIndex={mobileSidebarOpen ? undefined : -1}
        className={cn(
          "fixed inset-0 z-30 bg-background/80 backdrop-blur-sm transition-opacity duration-300 md:hidden",
          mobileSidebarOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={() => setMobileSidebarOpen(false)}
      />
      <aside
        className={cn(
          "app-sidebar fixed inset-y-0 start-0 z-40 flex h-screen w-[min(19.5rem,calc(100vw-1.5rem))] shrink-0 flex-col overflow-hidden border-e border-sidebar-border/90 bg-sidebar/95 text-sidebar-foreground backdrop-blur-xl transition-[width,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:translate-x-0",
          mobileSidebarOpen ? "translate-x-0" : "max-md:rtl:translate-x-full max-md:ltr:-translate-x-full",
          sidebarCollapsed ? "md:w-[4.5rem]" : "md:w-72",
        )}
      >
        <TooltipProvider delayDuration={100}>
          {/* Brand Header */}
          <div
            className={cn(
              "flex min-h-[4.25rem] items-center gap-3 border-b border-sidebar-border/80 px-3.5 py-3",
              sidebarCollapsed && "md:justify-center md:px-2",
            )}
          >
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
              <Fingerprint className="h-5 w-5" />
              <span className="absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-emerald-500" />
            </div>
            <div className={cn("min-w-0 flex-1", sidebarCollapsed && "md:hidden")}>
              {isEditingWorkspaceName ? (
                <input
                  autoFocus
                  value={workspaceName}
                  onChange={(event) => setWorkspaceName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") saveWorkspaceName();
                    if (event.key === "Escape") setIsEditingWorkspaceName(false);
                  }}
                  aria-label={ui("اسم النظام")}
                  className="w-full rounded-lg border border-primary/40 bg-background px-2.5 py-1 text-sm font-bold text-foreground outline-none"
                />
              ) : (
                <div className="flex items-center gap-1.5">
                  <h1 className="truncate text-[15px] font-bold tracking-tight">{workspaceName}</h1>
                  <button
                    type="button"
                    onClick={() => setIsEditingWorkspaceName(true)}
                    aria-label={ui("تعديل اسم النظام")}
                    title={ui("تعديل اسم النظام")}
                    className="rounded-md p-1 text-sidebar-foreground/45 transition-colors hover:bg-sidebar-accent/30 hover:text-sidebar-foreground"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <p className="mt-0.5 truncate text-[11px] font-medium text-sidebar-foreground/55">
                {ui("منظومة الموارد والمشاريع")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {isEditingWorkspaceName && (
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn("h-8 w-8", sidebarCollapsed && "md:hidden")}
                  onClick={saveWorkspaceName}
                  aria-label={ui("حفظ اسم النظام")}
                  title={ui("حفظ اسم النظام")}
                >
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-sidebar-foreground/65 hover:bg-sidebar-accent/30 md:hidden"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label={ui("إخفاء اللوحة الجانبية")}
                title={ui("إخفاء اللوحة الجانبية")}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Quick Section Search */}
          <div className={cn("px-3 pt-3", sidebarCollapsed && "md:hidden")}>
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sidebar-foreground/45" />
              <input
                ref={navSearchRef}
                type="search"
                value={navSearch}
                onChange={(event) => setNavSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setNavSearch("");
                }}
                placeholder={ui("بحث في الأقسام…")}
                aria-label={ui("بحث سريع في القائمة")}
                className="h-9 w-full rounded-xl border border-sidebar-border/80 bg-background/70 pe-12 ps-8 text-xs text-foreground placeholder:text-sidebar-foreground/45 focus:border-primary/50 focus:bg-background focus:outline-none"
              />
              {navSearch ? (
                <button
                  type="button"
                  onClick={() => setNavSearch("")}
                  aria-label={ui("مسح البحث")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-sidebar-foreground/50 hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd
                  dir="ltr"
                  className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 rounded border border-sidebar-border bg-muted/60 px-1.5 py-0.5 font-mono text-[9px] text-sidebar-foreground/50"
                >
                  Ctrl+K
                </kbd>
              )}
            </div>
          </div>

          {/* Architectural Navigation Groups */}
          <nav
            aria-label={ui("التنقل الرئيسي")}
            className={cn(
              "app-sidebar-nav flex-1 space-y-2 overflow-y-auto px-3 py-3",
              sidebarCollapsed && "md:px-2",
            )}
          >
            {filteredGroups.length === 0 ? (
              <p className={cn("px-2 py-6 text-center text-xs text-sidebar-foreground/55", sidebarCollapsed && "md:hidden")}>
                {ui("لا توجد أقسام مطابقة")}
              </p>
            ) : (
              filteredGroups.map((group, groupIndex) => {
                const isOpen = normalizedNavSearch ? true : openGroups.includes(group.key);
                const isGroupActive = group.items.some(
                  (item) => pathname === item.to || pathname.startsWith(item.to + "/"),
                );
                const GroupIcon = group.icon;
                return (
                  <div key={group.key} dir={dir} className="space-y-1">
                    {sidebarCollapsed && groupIndex > 0 && (
                      <div className="mx-auto my-2 hidden h-px w-8 bg-sidebar-border/80 md:block" />
                    )}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.key)}
                          aria-label={ui(group.label)}
                          aria-expanded={isOpen}
                          className={cn(
                            "group/hdr flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors",
                            isGroupActive
                              ? "text-primary"
                              : "text-sidebar-foreground/65 hover:text-sidebar-foreground",
                            sidebarCollapsed && "md:justify-center md:px-0 md:py-2",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <GroupIcon
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 transition-colors",
                                isGroupActive
                                  ? "text-primary"
                                  : "text-sidebar-foreground/50 group-hover/hdr:text-sidebar-foreground",
                              )}
                            />
                            <span className={cn("truncate", sidebarCollapsed && "md:hidden")}>
                              {ui(group.label)}
                            </span>
                          </span>
                          <span className={cn("flex items-center gap-1.5", sidebarCollapsed && "md:hidden")}>
                            <span
                              className={cn(
                                "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                                isGroupActive
                                  ? "bg-primary/12 text-primary"
                                  : "text-sidebar-foreground/45",
                              )}
                            >
                              {group.items.length}
                            </span>
                            <ChevronDown
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-300",
                                isOpen && "rotate-180",
                              )}
                            />
                          </span>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side={dir === "rtl" ? "left" : "right"} className={cn(!sidebarCollapsed && "hidden")}>
                        {ui(group.label)}
                      </TooltipContent>
                    </Tooltip>
                    <div
                      className={cn(
                        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                        isOpen || sidebarCollapsed ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                      )}
                    >
                      <div className="overflow-hidden">
                        <div
                          className={cn(
                            "space-y-0.5 pb-1 ps-1",
                            sidebarCollapsed && "md:space-y-1 md:ps-0",
                          )}
                        >
                          {group.items.map((item) => {
                            const active = pathname === item.to || pathname.startsWith(item.to + "/");
                            const Icon = item.icon;
                            return (
                              <Tooltip key={item.to}>
                                <TooltipTrigger asChild>
                                  <Link
                                    to={item.to as any}
                                    onClick={() => {
                                      if (window.innerWidth < 768) setMobileSidebarOpen(false);
                                    }}
                                    aria-label={ui(item.label)}
                                    className={cn(
                                      "group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] transition-all duration-200",
                                      sidebarCollapsed && "md:mx-auto md:h-10 md:w-10 md:justify-center md:gap-0 md:p-0",
                                      active
                                        ? "bg-card font-semibold text-foreground shadow-sm ring-1 ring-border/80 dark:bg-primary/15 dark:ring-primary/35"
                                        : "font-medium text-sidebar-foreground/75 hover:bg-background/60 hover:text-foreground",
                                    )}
                                    style={{
                                      animationDelay: `${delayByTo.get(item.to) ?? 0}ms`,
                                    }}
                                  >
                                    {active && !sidebarCollapsed && (
                                      <span className="sidebar-active-indicator absolute inset-y-2 start-1 w-[3px] rounded-full bg-primary" />
                                    )}
                                    <span
                                      className={cn(
                                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                                        sidebarCollapsed && "md:h-8 md:w-8",
                                        active
                                          ? "bg-primary/12 text-primary"
                                          : "text-sidebar-foreground/60 group-hover:bg-muted/80 group-hover:text-foreground",
                                      )}
                                    >
                                      <Icon className="h-4 w-4 shrink-0" />
                                    </span>
                                    <span className={cn("truncate", sidebarCollapsed && "md:hidden")}>
                                      {ui(item.label)}
                                    </span>
                                  </Link>
                                </TooltipTrigger>
                                <TooltipContent
                                  side={dir === "rtl" ? "left" : "right"}
                                  className={cn(!sidebarCollapsed && "hidden")}
                                >
                                  {ui(item.label)}
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </nav>

          {/* Footer Dock */}
          <div className="space-y-2.5 border-t border-sidebar-border/80 bg-sidebar-accent/10 p-3">
            <div className={cn("flex min-w-0 items-center gap-2.5", sidebarCollapsed && "md:justify-center")}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-sm font-bold text-primary ring-1 ring-primary/15">
                {userInitial}
              </span>
              <div className={cn("min-w-0 flex-1", sidebarCollapsed && "md:hidden")}>
                <p className="truncate text-xs font-bold">{displayUserName}</p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-sidebar-foreground/60">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                  <span className="truncate">
                    {isAdmin ? ui("مدير النظام") : isHR ? ui("الموارد البشرية") : roles[0] || ui("مستخدم")}
                  </span>
                </div>
              </div>
            </div>
            <div
              className={cn(
                "grid gap-1 rounded-xl border border-sidebar-border/80 bg-background/60 p-1",
                isAdmin ? "grid-cols-4" : "grid-cols-3",
                sidebarCollapsed && "md:grid-cols-1",
              )}
            >
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-full rounded-lg text-sidebar-foreground/70 hover:bg-card hover:text-foreground"
                onClick={toggleTheme}
                aria-label={themeMode === "dark" ? ui("تفعيل المظهر الفاتح") : ui("تفعيل المظهر الداكن")}
                title={themeMode === "dark" ? ui("المظهر الفاتح") : ui("المظهر الداكن")}
              >
                {themeMode === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              {isAdmin && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-full rounded-lg text-sidebar-foreground/70 hover:bg-card hover:text-foreground"
                  onClick={() => setCustomizerOpen(true)}
                  aria-label={ui("تخصيص القائمة")}
                  title={ui("تخصيص القائمة")}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="hidden h-8 w-full rounded-lg text-sidebar-foreground/70 hover:bg-card hover:text-foreground md:inline-flex"
                onClick={toggleSidebar}
                aria-label={sidebarCollapsed ? ui("توسيع القائمة") : ui("طي القائمة")}
                title={sidebarCollapsed ? ui("توسيع القائمة") : ui("طي القائمة")}
              >
                {sidebarCollapsed ? (
                  <ChevronLeft className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-full rounded-lg text-sidebar-foreground/70 hover:bg-destructive/10 hover:text-destructive"
                onClick={async () => {
                  await signOut();
                  navigate({ to: "/auth" });
                }}
                aria-label={ui("تسجيل الخروج")}
                title={ui("تسجيل الخروج")}
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </TooltipProvider>
      </aside>
      <main
        className={cn(
          "app-main min-w-0 flex-1 overflow-auto transition-[margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          sidebarCollapsed ? "md:ms-[4.5rem]" : "md:ms-72",
        )}
      >
        <div className="mx-auto max-w-[1520px] p-4 sm:p-6 xl:p-8">
          <header className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-border/80 bg-card/85 px-4 py-3 shadow-sm backdrop-blur-md">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                className="md:hidden"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label={ui("فتح القائمة")}
              >
                <Menu className="h-4 w-4" />
              </Button>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <span>{workspaceName}</span>
                  {activeGroup && (
                    <>
                      <span className="text-border">/</span>
                      <span>{ui(activeGroup.label)}</span>
                    </>
                  )}
                </p>
                <h2 className="truncate text-base font-bold sm:text-lg">
                  {ui(currentPage?.label) || ui("الملف الشخصي")}
                </h2>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <LanguageSwitch />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className="h-9 gap-2 rounded-xl border-border/80 bg-background/80 px-2.5 shadow-xs hover:bg-muted/70 sm:px-3"
                    aria-label={ui("قائمة الحساب الشخصي")}
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/12 text-xs font-bold text-primary">
                      {userInitial}
                    </span>
                    <span className="hidden max-w-32 truncate text-xs font-semibold sm:block">
                      {displayUserName}
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60" style={{ direction: dir }}>
                  <DropdownMenuLabel className="font-normal">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {profileName || user?.user_metadata?.full_name || ui("صاحب الحساب")}
                    </div>
                    <div className="mt-1 truncate text-xs text-muted-foreground">{user?.email}</div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {isAdmin && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">{ui("مدير النظام")}</span>
                      )}
                      {roles.map((role) => (
                        <span
                          key={role}
                          className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground"
                        >
                          {role}
                        </span>
                      ))}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/profile" className="cursor-pointer">
                      <UserCircle2 className="ml-2 h-4 w-4" />{ui(" الملف الشخصي")}</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer text-destructive focus:text-destructive"
                    onSelect={async () => {
                      await signOut();
                      navigate({ to: "/auth" });
                    }}
                  >
                    <LogOut className="ml-2 h-4 w-4" />{ui(" تسجيل الخروج")}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {canViewOperationalAlerts && (
                <Popover open={alertsOpen} onOpenChange={setAlertsOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="relative h-9 w-9 rounded-xl"
                      aria-label={(ui("مركز التنبيهات: ") + (alertCount) + ui(" تنبيه"))}
                      title={ui("مركز التنبيهات")}
                    >
                      <Bell className="h-4 w-4" />
                      {alertCount > 0 && (
                        <span className="absolute -left-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                          {alertCount > 99 ? "99+" : alertCount}
                        </span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    dir={dir}
                    align="end"
                    className="w-[min(22rem,calc(100vw-2rem))] p-0"
                  >
                    <div className="border-b px-4 py-3">
                      <p className="text-sm font-bold">{ui("التنبيهات التشغيلية")}</p>
                      <p className="text-xs text-muted-foreground">
                        {alertCount}{ui(" تنبيه حالي")}</p>
                    </div>
                    <div className="max-h-[min(65vh,28rem)] overflow-y-auto p-2">
                      {operationalAlertsQuery.isLoading ? (
                        <p className="p-3 text-sm text-muted-foreground">{ui("جارٍ فحص المؤشرات...")}</p>
                      ) : operationalAlertsQuery.error ? (
                        <p className="p-3 text-sm text-destructive">{ui("تعذر تحميل التنبيهات.")}</p>
                      ) : alertCount ? (
                        operationalAlerts.slice(0, 6).map((alert) => (
                          <Link
                            key={alert.id}
                            to={alert.href as any}
                            onClick={() => setAlertsOpen(false)}
                            className="block rounded-md border-r-4 border-r-amber-500 px-3 py-2.5 hover:bg-muted/60"
                          >
                            <p className="text-xs font-semibold">{alert.title}</p>
                            <p className="mt-1 text-[11px] text-muted-foreground">{alert.detail}</p>
                          </Link>
                        ))
                      ) : (
                        <p className="p-3 text-sm text-muted-foreground">{ui("لا توجد تنبيهات حالية.")}</p>
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </header>
          {permissionError ? (
            <div
              role="alert"
              className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 shadow-sm dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
            >{ui("تعذر التحقق من صلاحيات الحساب. أعد تحميل الصفحة، وإذا استمرت المشكلة تواصل مع مدير النظام.")}</div>
          ) : blocked && !allowedSections?.length ? (
            <div
              role="alert"
              className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground shadow-sm"
            >{ui("لا توجد واجهات مخصصة لهذا الحساب. تواصل مع مدير النظام لتحديث صلاحياتك.")}</div>
          ) : blocked ? null : (
            <GuideNavigation.Provider value={mergedGroups}>{children}</GuideNavigation.Provider>
          )}
        </div>
      </main>
      {customizerOpen && isAdmin && (
        <NavigationCustomizer
          groups={NAV_GROUPS.map((group) => ({ key: group.key, label: group.label }))}
          items={editorItems}
          initialLabels={navLabels}
          onClose={() => setCustomizerOpen(false)}
          updatedBy={user?.id ?? null}
        />
      )}
    </div>
  );
}
