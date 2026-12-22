import { useState, useContext } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  ClipboardCheck,
  Hash,
  MessageCircle,
  MessagesSquare,
  Pin,
  Plus,
  Search,
  Users,
  Volume2,
  VolumeX,
  Building2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { GuideNavigation } from "@/lib/guide-navigation";
import { chat, chatKey, kinds, type Contact, type Kind } from "@/lib/quick-chat";
import { Thread } from "./Thread";
import "./chat.css";
const icons = { direct: MessageCircle, group: Users, department: Building2, page: Hash };
export function QuickChat({
  canTask = false,
  user,
  room,
  select,
}: {
  canTask?: boolean;
  user: string;
  room?: string;
  select: (id?: string) => void;
}) {
  const pages = useContext(GuideNavigation)
    .flatMap((g) => g.items)
    .filter((x) => x.to !== "/quick-chat");
  const [open, show] = useState(false),
    [kind, filter] = useState("all"),
    [word, search] = useState(""),
    [offset, move] = useState(0);
  const q = useDebouncedValue(word.trim()),
    qc = useQueryClient();
  const inbox = useQuery({
    queryKey: [...chatKey(user), "inbox", q, kind, offset],
    queryFn: () => chat("inbox", { q, kind, offset }),
    refetchInterval: 18000,
    retry: false,
  });
  const data = inbox.data;
  const prefs = useMutation({
    mutationFn: ({ id, value }: { id?: string; value: boolean }) =>
      id ? chat("pin", { room: id, value }) : chat("silent", { value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKey(user) }),
    onError: (e) => toast.error(e.message),
  });
  const [alerts, enable] = useState(
    () => typeof window !== "undefined" && localStorage.getItem("chat-alerts:" + user) === "on",
  );
  async function notifications() {
    if (!("Notification" in window)) return toast.error("هذا المتصفح لا يدعم الإشعارات");
    if (!alerts && (await Notification.requestPermission()) !== "granted")
      return toast.error("اسمح بإشعارات الموقع من إعدادات المتصفح");
    localStorage.setItem("chat-alerts:" + user, alerts ? "off" : "on");
    enable(!alerts);
    toast.success(alerts ? "تم إيقاف الإشعارات" : "تم تشغيل إشعارات المتصفح أثناء فتح النظام");
  }
  return (
    <section className="qc" dir="rtl" data-room={!!room}>
      <aside className="qc-list">
        <div className="qc-top">
          <div className="qc-row">
            <span className="qc-logo">
              <MessagesSquare />
            </span>
            <div className="grow">
              <h1>المراسلات</h1>
              <small dir="ltr">QUICK CHAT</small>
            </div>
            <button
              className="qc-tool"
              title={data?.silent ? "تشغيل التنبيهات" : "كتم تنبيهات الكل"}
              disabled={!data || prefs.isPending}
              onClick={() => prefs.mutate({ value: !data?.silent })}
            >
              {data?.silent ? <VolumeX /> : <Volume2 />}
            </button>
            <button
              title="إشعارات المتصفح"
              aria-pressed={alerts}
              className="qc-tool"
              onClick={notifications}
            >
              <Bell />
            </button>
            <button className="qc-tool qc-new" title="محادثة جديدة" onClick={() => show(true)}>
              <Plus />
            </button>
          </div>
          <label className="qc-search">
            <Search />
            <input
              placeholder="بحث في المحادثات…"
              value={word}
              onChange={(e) => {
                search(e.target.value);
                move(0);
              }}
            />
          </label>
          <div className="qc-filters">
            {Object.entries({ all: "الكل", unread: "غير مقروءة", ...kinds }).map(([k, t]) => (
              <button
                key={k}
                aria-pressed={kind === k}
                onClick={() => {
                  filter(k);
                  move(0);
                }}
              >
                {t}
                {k === "unread" && !!data?.unread && " · " + data.unread}
              </button>
            ))}
          </div>
        </div>
        <div className="qc-scroll">
          {inbox.isError ? (
            <div role="alert" className="qc-status">
              {inbox.error.message}
              <Button variant="outline" onClick={() => inbox.refetch()}>
                إعادة المحاولة
              </Button>
            </div>
          ) : inbox.isPending ? (
            <p role="status" className="qc-status">
              جارٍ تحميل المحادثات…
            </p>
          ) : !data?.rows.length ? (
            <p className="qc-status">
              {q || kind !== "all" ? "لا توجد محادثات مطابقة" : "ابدأ أول محادثة مع فريقك"}
            </p>
          ) : (
            data.rows.map((c) => {
              const Icon = icons[c.kind];
              return (
                <div className="qc-person" key={c.id} data-current={room === c.id}>
                  <button className="qc-row min-w-0 grow text-start" onClick={() => select(c.id)}>
                    <span className="qc-avatar" data-kind={c.kind}>
                      <Icon />
                    </span>
                    <span className="grow min-w-0">
                      <span className="qc-row">
                        <b className="truncate grow">{c.name || "زميل"}</b>
                        <time>
                          {new Date(c.touched).toLocaleDateString("ar-IQ") ===
                          new Date().toLocaleDateString("ar-IQ")
                            ? new Date(c.touched).toLocaleTimeString("ar-IQ", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : new Date(c.touched).toLocaleDateString("ar-IQ", {
                                month: "short",
                                day: "numeric",
                              })}
                        </time>
                      </span>
                      <span className="qc-row">
                        <span className="truncate text-muted-foreground grow">
                          {c.preview || c.filename || "ابدأ المحادثة"}
                        </span>
                        {c.muted && <VolumeX />}
                        {c.unread > 0 && <span className="qc-count">{c.unread}</span>}
                      </span>
                    </span>
                  </button>
                  <button
                    title={c.pinned ? "إلغاء التثبيت" : "تثبيت المحادثة"}
                    className="qc-tool"
                    aria-pressed={c.pinned}
                    disabled={prefs.isPending}
                    onClick={() => prefs.mutate({ id: c.id, value: !c.pinned })}
                  >
                    <Pin />
                  </button>
                </div>
              );
            })
          )}
          {(offset > 0 || (data?.total ?? 0) > 40) && (
            <div className="qc-row justify-center">
              <Button variant="ghost" disabled={!offset} onClick={() => move(offset - 40)}>
                السابق
              </Button>
              <Button
                variant="ghost"
                disabled={offset + 40 >= (data?.total ?? 0)}
                onClick={() => move(offset + 40)}
              >
                التالي
              </Button>
            </div>
          )}
        </div>
        <div className="qc-foot">
          <Button onClick={() => show(true)} variant="ghost">
            <Plus />
            محادثة جديدة
          </Button>
          {pages.some((p) => p.to === "/tasks") && (
            <a href="/tasks">
              <ClipboardCheck />
              المهام
            </a>
          )}
        </div>
      </aside>
      {room ? (
        <Thread
          key={room}
          canTask={canTask && pages.some((p) => p.to === "/tasks")}
          user={user}
          room={room}
          pages={pages}
          back={() => select()}
        />
      ) : (
        <div className="qc-welcome">
          <div className="qc-symbol">
            <MessagesSquare />
            <span>@</span>
            <span>#</span>
          </div>
          <h2>تواصل مع فريقك</h2>
          <p>ابدأ محادثة، أو شارك مهمة وصفحة من النظام مع زملائك.</p>
          <Button onClick={() => show(true)}>
            <Plus />
            محادثة جديدة
          </Button>
          <div className="qc-tips">
            <span>@ إشارة لزميل</span>
            <span># مشاركة صفحة</span>
            <span>Ctrl + V لصق صورة</span>
          </div>
        </div>
      )}
      <Dialog open={open} onOpenChange={show}>
        <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>محادثة جديدة</DialogTitle>
          </DialogHeader>
          {open && (
            <Create
              user={user}
              pages={pages}
              done={(id) => {
                show(false);
                move(0);
                filter("all");
                search("");
                select(id);
                qc.invalidateQueries({ queryKey: chatKey(user) });
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
function Create({
  user,
  pages,
  done,
}: {
  user: string;
  pages: { to: string; label: string }[];
  done: (id: string) => void;
}) {
  const [kind, choose] = useState<Kind>("direct"),
    [list, set] = useState<Contact[]>([]),
    [title, name] = useState(""),
    [page, path] = useState(""),
    [word, search] = useState(""),
    [offset, move] = useState(0);
  const q = useDebouncedValue(word.trim()),
    department = kind === "department",
    multiple = kind === "group" || kind === "page";
  const choices = useQuery({
    queryKey: ["chat-picker", user, department, q, offset],
    queryFn: () => chat(department ? "departments" : "people", { q, offset }),
    retry: false,
  });
  const create = useMutation({
    mutationFn: () =>
      chat("create", {
        kind,
        title: kind === "page" ? pages.find((p) => p.to === page)?.label : title,
        ids: list.map((x) => x.id),
        department: department ? list[0].id : undefined,
        page: page || undefined,
      }),
    onSuccess: done,
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(kinds) as Kind[]).map((k) => (
          <Button
            size="sm"
            key={k}
            variant={k === kind ? "default" : "outline"}
            onClick={() => {
              choose(k);
              move(0);
              search("");
              set([]);
              path("");
            }}
          >
            {k === "group" ? "مجموعة خاصة" : kinds[k]}
          </Button>
        ))}
      </div>
      {kind === "group" && (
        <Input
          maxLength={100}
          placeholder="اسم المجموعة الخاصة"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      )}
      {kind === "page" && (
        <select
          className="w-full rounded-lg border bg-card p-2"
          value={page}
          onChange={(e) => path(e.target.value)}
        >
          <option value="">اختر صفحة</option>
          {pages.map((p) => (
            <option key={p.to} value={p.to}>
              {p.label}
            </option>
          ))}
        </select>
      )}
      <p className="text-sm text-muted-foreground">
        {department
          ? "المحادثة متاحة لأعضاء القسم الحاليين، بما فيهم من ينضم لاحقاً."
          : "اختر حسابات الزملاء. مشاركة صفحة لا تمنح صلاحية فتحها."}
      </p>
      <Input
        placeholder={department ? "ابحث عن قسمك" : "ابحث بالاسم"}
        value={word}
        onChange={(e) => {
          search(e.target.value);
          move(0);
        }}
      />
      {multiple && (
        <div className="flex flex-wrap gap-2">
          {list.map((p) => (
            <Button
              key={p.id}
              variant="secondary"
              size="sm"
              onClick={() => set(list.filter((x) => x.id !== p.id))}
            >
              {p.name}
              <X />
            </Button>
          ))}
        </div>
      )}
      <div className="max-h-56 overflow-y-auto">
        {choices.isError ? (
          <p role="alert">{choices.error.message}</p>
        ) : choices.isPending ? (
          "جارٍ البحث…"
        ) : !choices.data.length ? (
          "لا توجد نتائج"
        ) : (
          choices.data.map((p) => {
            const selected = list.some((x) => x.id === p.id);
            return (
              <button
                className="flex min-h-11 w-full items-center justify-between rounded-lg border-b p-2 hover:bg-muted"
                key={p.id}
                aria-pressed={selected}
                onClick={() =>
                  set(selected ? list.filter((x) => x.id !== p.id) : multiple ? [...list, p] : [p])
                }
              >
                {p.name || "زميل"}
                {selected && <Check className="size-4 text-primary" />}
              </button>
            );
          })
        )}
      </div>
      <div className="flex gap-2">
        {offset > 0 && (
          <Button variant="ghost" onClick={() => move(offset - 30)}>
            السابق
          </Button>
        )}
        {choices.data?.length === 30 && (
          <Button variant="ghost" onClick={() => move(offset + 30)}>
            التالي
          </Button>
        )}
      </div>
      <Button
        className="w-full"
        disabled={
          !list.length ||
          create.isPending ||
          (kind === "group" && !title.trim()) ||
          (kind === "page" && !page)
        }
        onClick={() => create.mutate()}
      >
        {create.isPending ? "جارٍ الفتح…" : "فتح المحادثة"}
      </Button>
    </div>
  );
}
