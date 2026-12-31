import { PunchNotice } from "@/components/OutsidePlan";
import { eligiblePage, includesPage, matchesPage } from "@/lib/account-pages";
import { direction, ui } from "@/lib/ui-language";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { GuideNavigation } from "@/lib/guide-navigation";
import { useChatSignals } from "@/lib/quick-chat";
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
  MessagesSquare,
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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Network,
  ShieldAlert,
  ShieldCheck,
  IdCard,
  Radar,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NotificationCenter } from "@/components/NotificationCenter";
import { supabase } from "@/integrations/supabase/client";
import { NavigationCustomizer } from "@/components/NavigationCustomizer";
import { useIsMobile } from "@/hooks/use-mobile";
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
  { to: "/quick-chat", label: "Quick Chat · المراسلات", icon: MessagesSquare },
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
  { to: "/attendance-forms", label: "الاستمارات الإلكترونية", icon: FileSignature },
  { to: "/forms", label: "مركز النماذج", icon: FileSignature },
  { to: "/certifications", label: "الشهادات والدورات", icon: Award, access: "hr" },
  { to: "/penalties", label: "العقوبات والتغييب", icon: FileWarning },
  { to: "/employees", label: "الموظفون", icon: Users },
  { to: "/employee-ids", label: "الهويات الوظيفية", icon: IdCard, access: "hr" },
  { to: "/security-clearances", label: "التصاريح الأمنية", icon: ShieldCheck, access: "hr" },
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

export const SECTION_OPTIONS = nav.map(item => ({ to: item.to, label: item.label, access: "access" in item ? item.access : undefined }));

type NavItem = (typeof nav)[number];

const NAV_GROUPS = [
  {
    key: "home",
    label: "العمليات والتشغيل الميداني",
    icon: Radar,
    tos: [
      "/dashboard",
      "/quick-chat",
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
    tos: [
      "/employees",
      "/employee-ids",
      "/security-clearances",
      "/hiring-requests",
      "/departments",
      "/leaves",
      "/penalties",
      "/attendance-forms",
      "/forms",
      "/certifications",
    ],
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
    isOwner,
    isHR,
    isCompanyManager,
    signOut,
    allowedSections,
    permissionsLoading,
    permissionError,
  } = useAuth();
  const navigate = useNavigate();
  const planningMembership = useQuery({
    queryKey: ["planning-department-membership", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data } = await supabase.rpc("is_planning_department_member" as never);
      return data === true;
    },
  });

  const [hasLinkedEmployee, setHasLinkedEmployee] = useState<boolean>();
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
  const checkingScope = permissionsLoading ||
    (!!allowedSections && ((allowedSections.includes("/projects") && planningMembership.isPending) ||
      (allowedSections.includes("/leaves") && hasLinkedEmployee === undefined)));
  const visibleNav = nav.filter(item => !permissionsLoading && !permissionError && (isOwner ||
    (includesPage(allowedSections, item.to) && eligiblePage(item, {
      roles, isCompanyManager, hasLinkedEmployee, planningMember: planningMembership.data,
    }))));
  const blocked = !checkingScope && !isOwner && allowedSections !== null && pathname !== "/profile" &&
    !visibleNav.some(item => matchesPage(item.to, pathname));

  const firstPage = visibleNav[0]?.to;
  const chatUnread = useChatSignals(
    visibleNav.some(item => item.to === "/quick-chat") ? user?.id ?? "" : "",
    pathname === "/quick-chat",
  );
  useEffect(() => {
    if (blocked && firstPage) void navigate({ to: firstPage, replace: true });
  }, [blocked, firstPage, navigate, pathname]);
  const mobile = useIsMobile();
  const [desktopCollapsed, setSidebarCollapsed] = useState(false);
  const sidebarCollapsed = !mobile && desktopCollapsed;
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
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
    if (!mobile) setMobileSidebarOpen(false);
    else if (mobileSidebarOpen) closeButton.current?.focus({preventScroll:true});
  }, [mobile, mobileSidebarOpen]);

  function closeDrawer() {
    setMobileSidebarOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus({preventScroll:true}));
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (window.innerWidth < 768) setMobileSidebarOpen(true);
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
    <div dir={dir} data-overview={pathname.replace(/\/$/, "") === "/dashboard" || undefined} className="app-shell flex min-h-screen bg-background">
      <button
        aria-label={ui("إغلاق القائمة")}
        aria-hidden={!mobileSidebarOpen}
        className={cn(
          "fixed inset-0 z-30 bg-slate-950/45 backdrop-blur-md transition-opacity duration-300 md:hidden",
          mobileSidebarOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        tabIndex={-1}
        onClick={closeDrawer}
      />
      <aside
        id="workspace-navigation"
        inert={mobile && !mobileSidebarOpen}
        onKeyDown={event=>{
          if (event.key==="Escape" && mobileSidebarOpen && !event.defaultPrevented && !isEditingWorkspaceName) closeDrawer();
        }}
        className={cn(
          "app-sidebar fixed inset-y-0 start-0 z-40 flex h-dvh w-[min(19.5rem,calc(100vw-1.25rem))] shrink-0 flex-col overflow-hidden text-white transition-[width,transform] duration-300 md:inset-y-3 md:start-3 md:h-[calc(100dvh-1.5rem)] md:translate-x-0",
          mobileSidebarOpen ? "translate-x-0" : "max-md:rtl:translate-x-full max-md:ltr:-translate-x-full",
          sidebarCollapsed ? "md:w-[4.75rem]" : "md:w-[17.75rem]",
        )}
      >
        <TooltipProvider delayDuration={90}>
          {/* Brand Header + Circular Collapse Trigger */}
          <div
            className={cn(
              "flex min-h-[4.5rem] items-center gap-3 border-b border-white/12 px-4 py-3.5",
              sidebarCollapsed && "md:flex-col md:justify-center md:gap-2 md:px-2 md:py-3",
            )}
          >
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white shadow-inner ring-1 ring-white/25 backdrop-blur-md">
              <Fingerprint className="h-5 w-5" />
              <span className="absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0b352f] bg-emerald-400" />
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
                  className="w-full rounded-xl border border-white/30 bg-white/15 px-2.5 py-1 text-sm font-bold text-white placeholder:text-white/60 backdrop-blur-md outline-none"
                />
              ) : (
                <div className="flex items-center gap-1.5">
                  <h1 className="truncate text-[15px] font-extrabold tracking-tight text-white">
                    {workspaceName}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setIsEditingWorkspaceName(true)}
                    aria-label={ui("تعديل اسم النظام")}
                    title={ui("تعديل اسم النظام")}
                    className="rounded-full p-1 text-white/55 transition-colors hover:bg-white/15 hover:text-white"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <p className="mt-0.5 truncate text-[11px] font-medium text-emerald-100/65">
                {ui("منظومة الموارد والمشاريع")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {isEditingWorkspaceName && (
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-8 w-8 rounded-full text-emerald-200 hover:bg-white/15 hover:text-white",
                    sidebarCollapsed && "md:hidden",
                  )}
                  onClick={saveWorkspaceName}
                  aria-label={ui("حفظ اسم النظام")}
                  title={ui("حفظ اسم النظام")}
                >
                  <ClipboardCheck className="h-4 w-4" />
                </Button>
              )}
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label={sidebarCollapsed ? ui("توسيع القائمة") : ui("طي القائمة")}
                title={sidebarCollapsed ? ui("توسيع القائمة") : ui("طي القائمة")}
                className="hidden h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/12 text-white/85 backdrop-blur-md transition-all duration-200 hover:scale-105 hover:bg-white/22 hover:text-white md:inline-flex"
              >
                {sidebarCollapsed ? (
                  <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-0 ltr:rotate-180" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 rtl:rotate-0 ltr:rotate-180" />
                )}
              </button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full text-white/75 hover:bg-white/15 hover:text-white md:hidden"
                ref={closeButton}
                onClick={closeDrawer}
                aria-label={ui("إخفاء اللوحة الجانبية")}
                title={ui("إخفاء اللوحة الجانبية")}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Section search */}
          <div className={cn("px-3.5 pt-3.5", sidebarCollapsed && "md:px-2 md:pt-3")}>
            {sidebarCollapsed ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => {
                      setSidebarCollapsed(false);
                      window.localStorage.setItem("zkt-sidebar-collapsed-v2", "false");
                      window.setTimeout(() => navSearchRef.current?.focus(), 60);
                    }}
                    aria-label={ui("بحث سريع في القائمة")}
                    className="mx-auto hidden h-10 w-10 items-center justify-center rounded-2xl border border-white/18 bg-white/12 text-white/85 backdrop-blur-md transition-all duration-200 hover:bg-white/22 hover:text-white md:flex"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side={dir === "rtl" ? "left" : "right"}>
                  {ui("بحث في الأقسام…")} (Ctrl+K)
                </TooltipContent>
              </Tooltip>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
                <input
                  ref={navSearchRef}
                  type="search"
                  value={navSearch}
                  onChange={(event) => setNavSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && navSearch) {
                      event.preventDefault();
                      setNavSearch("");
                    }
                  }}
                  placeholder={ui("بحث في الأقسام…")}
                  aria-label={ui("بحث سريع في القائمة")}
                  className="h-9 w-full rounded-2xl border border-white/18 bg-white/12 pe-12 ps-8 text-xs text-white placeholder:text-white/55 backdrop-blur-md transition-all focus:border-white/40 focus:bg-white/18 focus:outline-none"
                />
                {navSearch ? (
                  <button
                    type="button"
                    onClick={() => {
                      setNavSearch("");
                      navSearchRef.current?.focus();
                    }}
                    aria-label={ui("مسح البحث")}
                    className="absolute end-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <kbd
                    dir="ltr"
                    className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-white/65"
                  >
                    Ctrl+K
                  </kbd>
                )}
              </div>
            )}
          </div>

          {/* Navigation Groups */}
          <nav
            aria-label={ui("التنقل الرئيسي")}
            className={cn(
              "app-sidebar-nav flex-1 space-y-2.5 overflow-y-auto px-3 py-3.5",
              sidebarCollapsed && "md:px-2",
            )}
          >
            {filteredGroups.length === 0 ? (
              <p
                className={cn(
                  "px-2 py-6 text-center text-xs text-white/60",
                  sidebarCollapsed && "md:hidden",
                )}
              >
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
                      <div className="mx-auto my-2 hidden h-px w-8 bg-white/15 md:block" />
                    )}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.key)}
                          aria-label={ui(group.label)}
                          aria-expanded={isOpen}
                          data-active-group={isGroupActive || undefined}
                          className={cn(
                            "group/hdr flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition-colors",
                            isGroupActive
                              ? "text-emerald-200"
                              : "text-white/60 hover:text-white/95",
                            sidebarCollapsed && "md:hidden",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <GroupIcon
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 transition-colors",
                                isGroupActive
                                  ? "text-emerald-300"
                                  : "text-white/50 group-hover/hdr:text-white/85",
                              )}
                            />
                            <span className="truncate">{ui(group.label)}</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                                isGroupActive
                                  ? "bg-emerald-400/20 text-emerald-200"
                                  : "bg-white/8 text-white/55",
                              )}
                            >
                              {group.items.length}
                            </span>
                            <ChevronDown
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-300",
                                isOpen && "rotate-180",
                              )}
                            />
                          </span>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent
                        side={dir === "rtl" ? "left" : "right"}
                        className={cn(!sidebarCollapsed && "hidden")}
                      >
                        {ui(group.label)}
                      </TooltipContent>
                    </Tooltip>
                    <div
                      className={cn(
                        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                        isOpen || sidebarCollapsed ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                      )}
                      inert={!isOpen && !sidebarCollapsed}
                    >
                      <div className="overflow-hidden">
                        <div
                          className={cn(
                            "space-y-1 pb-1",
                            sidebarCollapsed && "md:space-y-1.5",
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
                                    aria-current={active ? "page" : undefined}
                                    className={cn(
                                      "group relative flex items-center gap-2.5 rounded-full px-3 py-2 text-[13px] transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                                      sidebarCollapsed &&
                                        "md:mx-auto md:h-10 md:w-10 md:justify-center md:gap-0 md:p-0",
                                      active
                                        ? "font-bold"
                                        : "font-medium text-white/85 hover:bg-white/10 hover:text-white",
                                    )}
                                    style={{
                                      animationDelay: `${delayByTo.get(item.to) ?? 0}ms`,
                                    }}
                                  >
                                    <span
                                      className={cn(
                                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all duration-200",
                                        sidebarCollapsed && "md:h-8 md:w-8",
                                        active
                                          ? "bg-emerald-950/10 text-emerald-900"
                                          : "bg-white/8 text-white/80 group-hover:scale-105 group-hover:bg-white/15 group-hover:text-white",
                                      )}
                                    >
                                      <Icon className="h-4 w-4 shrink-0" />
                                    </span>
                                    <span className={cn("truncate", sidebarCollapsed && "md:hidden")}>
                                      {ui(item.label)}
                                    </span>
                                    {item.to === "/quick-chat" && chatUnread > 0 && (
                                      <span
                                        className={cn(
                                          "ms-auto rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums",
                                          active
                                            ? "bg-emerald-700 text-white"
                                            : "bg-emerald-400 text-emerald-950",
                                          sidebarCollapsed && "md:hidden",
                                        )}
                                      >
                                        {chatUnread}
                                      </span>
                                    )}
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

          {/* Sidebar utilities and profile */}
          <div className="space-y-3 border-t border-white/12 bg-black/15 p-3 backdrop-blur-md">
            <div
              className={cn(
                "grid gap-1 rounded-2xl border border-white/15 bg-white/10 p-1 backdrop-blur-md",
                isAdmin ? "grid-cols-4" : "grid-cols-3",
                sidebarCollapsed && "md:grid-cols-1",
              )}
            >
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-full rounded-xl text-white/80 hover:bg-white/18 hover:text-white"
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
                  className="h-8 w-full rounded-xl text-white/80 hover:bg-white/18 hover:text-white"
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
                className="hidden h-8 w-full rounded-xl text-white/80 hover:bg-white/18 hover:text-white md:inline-flex"
                onClick={toggleSidebar}
                aria-label={sidebarCollapsed ? ui("توسيع القائمة") : ui("طي القائمة")}
                title={sidebarCollapsed ? ui("توسيع القائمة") : ui("طي القائمة")}
              >
                {sidebarCollapsed ? (
                  <ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
                ) : (
                  <ChevronRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-full rounded-xl text-white/80 hover:bg-red-500/25 hover:text-red-200"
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

            <div className={cn("flex min-w-0 items-center gap-2.5 px-1", sidebarCollapsed && "md:justify-center md:px-0")}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/18 text-sm font-bold text-white ring-1 ring-white/25 backdrop-blur-md">
                {userInitial}
              </span>
              <div className={cn("min-w-0 flex-1", sidebarCollapsed && "md:hidden")}>
                <p className="truncate text-xs font-bold text-white">{displayUserName}</p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-emerald-100/70">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span className="truncate">
                    {isAdmin ? ui("مدير النظام") : isHR ? ui("الموارد البشرية") : roles[0] || ui("مستخدم")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </TooltipProvider>
      </aside>
      <main
        inert={mobile && mobileSidebarOpen}
        className={cn(
          "app-main min-w-0 flex-1 overflow-auto transition-[margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          sidebarCollapsed ? "md:ms-[5.75rem]" : "md:ms-[18.75rem]",
        )}
      >
        <div className={pathname === "/employees" || pathname === "/employees/" || pathname === "/quick-chat"
          ? "w-full min-w-0 p-3 sm:p-4 xl:p-5"
          : "mx-auto max-w-[1520px] p-4 sm:p-6 xl:p-8"}>
          <div className="workspace-bar-container">
          <header className="workspace-topbar">
            <div className="flex min-w-0 items-center gap-2.5">
              <Button
                ref={menuButton}
                aria-controls="workspace-navigation"
                aria-expanded={mobileSidebarOpen}
                variant="outline"
                size="icon"
                className="md:hidden"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label={ui("فتح القائمة")}
              >
                <Menu className="h-4 w-4" />
              </Button>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-muted-foreground">
                  <span>{workspaceName}</span>
                  {activeGroup && (
                    <>
                      <span aria-hidden className="opacity-60">/</span>
                      <span>{ui(activeGroup.label)}</span>
                    </>
                  )}
                </p>
                <h2 className="truncate text-base font-bold sm:text-lg">
                  {ui(currentPage?.label) || ui("الملف الشخصي")}
                </h2>
              </div>
            </div>
            <div className="workspace-actions">
              <Button variant="outline" size="icon" onClick={toggleTheme}
                title={themeMode === "dark" ? ui("تفعيل المظهر الفاتح") : ui("تفعيل المظهر الداكن")}
                aria-label={themeMode === "dark" ? ui("تفعيل المظهر الفاتح") : ui("تفعيل المظهر الداكن")}>
                {themeMode === "dark" ? <Sun className="text-amber-300" /> : <Moon />}
              </Button>
              <LanguageSwitch />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className="workspace-account h-9 gap-2 rounded-xl border-border/80 bg-background/80 px-2.5 shadow-xs hover:bg-muted/70 sm:px-3"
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
                <NotificationCenter key={user?.id} userId={user?.id ?? ""} dir={dir} allowed={href=>!allowedSections || visibleNav.some(item=>matchesPage(item.to,href.split("?")[0]))} />
              )}
            </div>
          </header>
          </div>
          {user && !permissionError && <PunchNotice uid={user.id}/>}
          {permissionError ? (
            <div
              role="alert"
              className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 shadow-sm dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
            >{ui("تعذر التحقق من صلاحيات الحساب. أعد تحميل الصفحة، وإذا استمرت المشكلة تواصل مع مدير النظام.")}</div>
          ) : checkingScope ? <p role="status">{ui("جارٍ التحقق من الصلاحيات…")}</p> : blocked && !firstPage ? (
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
