import { useState, useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  Bell,
  BellRing,
  CheckCheck,
  ClipboardList,
  FileClock,
  Package,
  X,
  Undo2,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useOperationalAlerts } from "@/hooks/use-operational-alerts";
import { todayInBaghdad } from "@/lib/date-time";
import { ui } from "@/lib/ui-language";
import type { OperationalAlert } from "@/lib/operational-alerts";

type Notice = OperationalAlert & { key: string };
function NoticeCard({
  notice,
  hide,
  close,
}: {
  notice: Notice;
  hide: () => void;
  close: () => void;
}) {
  const origin = useRef<number | null>(null);
  const swiped = useRef(false);
  const [offset, move] = useState(0);
  const Icon = { stock: Package, document: FileClock, task: ClipboardList }[notice.kind];
  const [tone, label] = {
    critical: ["bg-rose-600", ui("عاجل")],
    warning: ["bg-amber-700", ui("تنبيه")],
    follow_up: ["bg-teal-700", ui("متابعة")],
  }[notice.severity];
  return (
    <li className="relative overflow-hidden rounded-[1.25rem] bg-destructive/10">
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-between px-4 text-destructive"
      >
        <X />
        <X />
      </div>
      <div
        style={{ transform: "translateX(" + offset + "px)" }}
        className="relative flex touch-pan-y items-center rounded-[1.25rem] border bg-card shadow-sm motion-safe:transition-transform motion-safe:duration-150"
        onPointerDown={(e) => {
          swiped.current = false;
          if (e.pointerType !== "mouse") origin.current = e.clientX;
        }}
        onPointerMove={(e) => {
          if (origin.current !== null) {
            const dx = e.clientX - origin.current;
            if (Math.abs(dx) > 10) swiped.current = true;
            move(dx);
          }
        }}
        onPointerCancel={() => {
          origin.current = null;
          move(0);
        }}
        onPointerUp={(e) => {
          const remove = origin.current !== null && Math.abs(e.clientX - origin.current) > 68;
          origin.current = null;
          move(0);
          if (remove) {
            e.preventDefault();
            hide();
          }
        }}
        onClickCapture={(e) => {
          if (swiped.current && e.detail) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <Link
          draggable={false}
          to={notice.href as never}
          onClick={close}
          className="flex min-w-0 flex-1 gap-3 rounded-2xl p-3 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <span
            className={
              "grid size-10 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-white/25 to-transparent text-white shadow-sm " +
              tone
            }
          >
            <Icon size={20} />
          </span>
          <span className="min-w-0 text-start">
            <span className="block text-[11px] font-medium text-muted-foreground">
              {label} · <bdi>{notice.date}</bdi>
            </span>
            <strong className="block text-sm">{notice.title}</strong>
            <span className="block text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
              {notice.detail}
            </span>
          </span>
        </Link>
        <button
          aria-label={ui("إخفاء") + " " + notice.title}
          onClick={hide}
          className="me-1 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X size={17} />
        </button>
      </div>
    </li>
  );
}

function readHidden(key: string, day: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved?.day === day && Array.isArray(saved.keys)) return saved.keys;
  } catch {
    /* Storage may be disabled. */
  }
  return [];
}
export function NotificationCenter({
  userId,
  dir,
  allowed,
}: {
  userId: string;
  dir: "rtl" | "ltr";
  allowed: (href: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [take, setTake] = useState(12);
  const query = useOperationalAlerts(take);
  const day = todayInBaghdad(),
    key = "erp:alerts:" + userId;
  const [saved, setSaved] = useState(() => ({ day, keys: readHidden(key, day) }));
  const [undo, setUndo] = useState<string[]>([]);
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    setUndo([]);
  }, [day]);
  const hidden = new Set(saved.day === day ? saved.keys : []);
  const visible = (item: { key: string; href: string }) =>
    allowed(item.href) && !hidden.has(item.key);
  const index = query.data?.index.filter(visible) ?? [];
  const notices = query.data?.recent.filter(visible) ?? [];
  const count = index.length;
  function save(keys: string[]) {
    const next = { day, keys };
    setSaved(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setTemporary(true);
    }
  }
  function hide(keys: string[]) {
    setUndo(keys);
    save([...hidden, ...keys]);
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          aria-label={ui("مركز التنبيهات") + " " + count}
          className="relative grid size-10 place-items-center rounded-full border bg-card/70 shadow-sm transition-colors hover:bg-primary/10 aria-expanded:bg-primary/15"
        >
          {open ? <BellRing size={18} className="text-primary" /> : <Bell size={18} />}
          {!!count && (
            <span className="absolute -left-1 -top-1 min-w-5 rounded-full bg-rose-600 px-1 text-[11px] font-bold leading-5 text-white ring-2 ring-background">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        dir={dir}
        align="end"
        aria-label={ui("مركز التنبيهات")}
        className="flex max-h-[min(80dvh,var(--radix-popover-content-available-height))] w-[min(25rem,calc(100vw-1rem))] flex-col gap-2 overflow-hidden rounded-[1.75rem] border bg-popover/90 bg-gradient-to-br from-primary/15 via-transparent to-sky-500/10 p-2.5 shadow-2xl backdrop-blur-2xl motion-reduce:animate-none"
      >
        <header className="flex items-center justify-between gap-2 px-2 pt-2">
          <h2 className="font-bold">
            {ui("مركز التنبيهات")} <span className="text-sm text-muted-foreground">{count}</span>
          </h2>
          {!!count && (
            <button
              className="rounded-full border bg-card/80 px-3 py-2 text-xs font-semibold hover:bg-muted"
              onClick={() => hide(index.map((x) => x.key))}
            >
              {ui("إخفاء الكل")}
            </button>
          )}
        </header>
        <p className="px-2 text-xs text-muted-foreground">
          {temporary ? ui("الإخفاء مؤقت في هذه الجلسة") : ui("الإخفاء لليوم على هذا الجهاز فقط")}
        </p>
        {!!undo.length && (
          <div
            role="status"
            className="flex items-center justify-between rounded-2xl bg-foreground px-3 py-2 text-xs text-background"
          >
            {ui("تم الإخفاء")} ({undo.length})
            <button
              className="flex items-center gap-1 p-1 font-bold"
              onClick={() => {
                undo.forEach((k) => hidden.delete(k));
                save([...hidden]);
                setUndo([]);
              }}
            >
              <Undo2 size={15} />
              {ui("تراجع")}
            </button>
          </div>
        )}
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {query.isLoading ? (
            <p className="p-5 text-sm">{ui("جارٍ تحميل التنبيهات…")}</p>
          ) : query.isError ? (
            <button className="p-4 text-sm text-destructive" onClick={() => void query.refetch()}>
              {ui("تعذر التحميل · إعادة المحاولة")}
            </button>
          ) : !count ? (
            <div className="grid justify-items-center gap-2 py-8 text-sm">
              <CheckCheck className="text-primary" />
              {ui("لا توجد تنبيهات ظاهرة")}
            </div>
          ) : (
            <>
              <ul className="space-y-2">
                {notices.map((n) => (
                  <NoticeCard
                    key={n.key}
                    notice={n}
                    hide={() => hide([n.key])}
                    close={() => setOpen(false)}
                  />
                ))}
              </ul>
              {count > notices.length && (
                <button
                  className="w-full rounded-xl p-3 text-sm font-bold hover:bg-muted"
                  disabled={query.isFetching}
                  onClick={() => {
                    const next =
                      query.data?.index.findIndex((item, i) => i >= take && visible(item)) ?? -1;
                    setTake(Math.max(next, take) + 12);
                  }}
                >
                  {ui("عرض المزيد")} ({count - notices.length})
                </button>
              )}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
