import { DocumentPrintPreview } from "@/components/DocumentPrintPreview";
import { OperationsPage } from "@/components/OperationsSheet";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Pin,
  ThumbsUp,
  ListPlus, Printer,
  Bell,
  BellOff,
  Bookmark,
  Check,
  CheckCheck,
  ClipboardCheck,
  Copy,
  FileDown,
  FolderOpen,
  Hash,
  Reply,
  Search,
  Users,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { chat, chatKey, kinds, type Message } from "@/lib/quick-chat";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Composer } from "./Composer";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
type Page = { to: string; label: string };
export function Thread({
  canTask,
  user,
  room,
  pages,
  back,
}: {
  canTask: boolean;
  user: string;
  room: string;
  pages: Page[];
  back: () => void;
}) {
  const qc = useQueryClient(),
    [mode, view] = useState("all"),
    [word, search] = useState(""),
    [searching, find] = useState(false),
    [offset, move] = useState(0);
  const [paper,setPaper]=useState<Message|null>(null);
  const [reply, setReply] = useState<Message>(),
    [visible, focus] = useState(() => !document.hidden);
  const q = useDebouncedValue(word.trim()),
    members = mode === "members";
  const info = useQuery({
    queryKey: [...chatKey(user), room, "info"],
    queryFn: () => chat("info", { room }),
    retry: false,
    refetchInterval: 30000,
  });
  const data = info.data;
  const [target, inspect] = useState<{ message: number; likes: boolean; offset: number } | undefined>(() => {
    const message=Number(typeof location==="undefined"?undefined:location.hash.match(/^#message-(\d+)$/)?.[1]);
    return Number.isSafeInteger(message) && message>0 ? {message,likes:false,offset:0} : undefined;
  });
  const pinned = useQuery({
    queryKey: [...chatKey(user), room, "pinned"],
    queryFn: () => chat("history", { room, kind: "pinned" }),
    enabled: !!data,
    refetchInterval: 25000,
  });
  const focusMessage = useQuery({
    queryKey: [...chatKey(user), room, "target", target?.message],
    queryFn: () => chat("history", { room, target: target?.message }),
    enabled: !!target && !target.likes,
  });
  const likes = useQuery({
    queryKey: [...chatKey(user), room, "likes", target],
    queryFn: () => chat("likes", { room, message: target?.message, offset: target?.offset }),
    enabled: !!target?.likes,
  });
  const people = useQuery({
    queryKey: [...chatKey(user), room, "members", q, offset],
    queryFn: () => chat("members", { room, q, offset }),
    enabled: !!data && members,
  });
  const log = useInfiniteQuery({
    queryKey: [...chatKey(user), room, "history", mode, q],
    queryFn: ({ pageParam }) => chat("history", { room, kind: mode, q, message: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length === 40 ? last[0].id : undefined),
    enabled: !!data && !members,
    retry: false,
    refetchInterval: 12000,
  });
  const rows = log.data?.pages.slice().reverse().flat() ?? [];
  const last = rows.at(-1)?.id,
    box = useRef<HTMLDivElement>(null),
    near = useRef(true),
    prior = useRef<number | undefined>(undefined);
  const [down, jump] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: chatKey(user) });
  const act = useMutation({
    mutationFn: ({
      action,
      message,
      value,
    }: {
      action: "mute" | "star" | "send" | "like" | "highlight";
      message?: number;
      value?: boolean;
    }) =>
      chat(action, {
        room,
        message,
        value,
        ...(action === "send" ? { kind: "buzz", nonce: crypto.randomUUID() } : {}),
      }),
    onSuccess: (_, v) => {
      if (v.action === "send") toast.success("تم إرسال التنبيه");
      void refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  useEffect(() => {
    const change = () => focus(!document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !last || members) return;
    if (near.current || !prior.current) {
      el.scrollTop = el.scrollHeight;
      jump(false);
    } else if (last !== prior.current) jump(true);
    prior.current = last;
  }, [last, members]);
  const [bottom, atBottom] = useState(true);
  useEffect(() => {
    if (!visible || !last || mode !== "all" || q || !bottom || log.isError) return;
    void chat("read", { room, message: last })
      .then(() => {
        for (const k of ["summary", "inbox"])
          void qc.invalidateQueries({ queryKey: [...chatKey(user), k] });
      })
      .catch(() => toast.error("تعذر تحديث حالة القراءة"));
  }, [room, user, mode, q, last, visible, bottom, qc, log.isError]);
  function changeMode(v: string) {
    view(v);
    search("");
    move(0);
    find(false);
    prior.current = undefined;
    near.current = true;
    atBottom(true);
  }
  if (info.isError || !data)
    return (
      <div className="qc-status">
        <Button variant="outline" onClick={back}>
          رجوع
        </Button>
        {info.isError ? info.error.message : "جارٍ فتح المحادثة…"}
      </div>
    );
  return (
    <article className="qc-thread">
      {paper && <DocumentPrintPreview title="مراسلة داخلية" count={1} onClose={()=>setPaper(null)}>
        <OperationsPage title="مراسلة داخلية" subject={data.name || "محادثة"} date={new Date(paper.sent).toLocaleString("sv-SE",{timeZone:"Asia/Baghdad"})} code={"رسالة "+paper.id} status={kinds[data.kind]}
          metrics={[["المرسل",paper.name || (paper.author===user?"أنا":"—")],["التوقيت","بغداد"],["المرفق",paper.filename || "—"]]} signatures={["الاستلام","المتابعة"]}>
          {paper.quote && <p>رداً على · {paper.quote}</p>}
          <div className="fleet-notes"><b>نص الرسالة</b><p dir="auto">{paper.body}</p></div>
          <div className="fleet-line">الإجراء المطلوب</div>
        </OperationsPage>
      </DocumentPrintPreview>}
      <header className="qc-head">
        <div className="qc-row grow min-w-0">
          <button title="العودة للمحادثات" className="qc-tool" onClick={back}>
            <ArrowRight />
          </button>
          <button className="min-w-0 text-start" onClick={() => changeMode("members")}>
            <h2 className="truncate">{data.name || "محادثة"}</h2>
            <small>
              {kinds[data.kind]} · {data.size} مشارك
            </small>
          </button>
          {data.page_path && pages.some((p) => p.to === data.page_path) && (
            <a href={data.page_path}>فتح الصفحة</a>
          )}
        </div>
        <div className="qc-row flex-wrap">
          {pages.some((p) => p.to === "/tasks") && (
            <a className="qc-tool" title="المهام" href="/tasks">
              <ClipboardCheck />
            </a>
          )}
          <button
            title="بحث في المحادثة"
            className="qc-tool"
            aria-pressed={searching}
            onClick={() => {
              find(!searching);
              search("");
            }}
          >
            <Search />
          </button>
          <button
            className="qc-tool"
            title={data.muted ? "تشغيل التنبيهات" : "كتم المحادثة"}
            disabled={act.isPending}
            onClick={() => act.mutate({ action: "mute", value: !data.muted })}
          >
            {data.muted ? <BellOff /> : <Bell />}
          </button>
          <button
            className="qc-buzz"
            title="تنبيه فوري"
            disabled={act.isPending}
            onClick={() => {
              if (confirm("إرسال تنبيه فوري إلى أعضاء المحادثة؟")) act.mutate({ action: "send" });
            }}
          >
            <Zap /> Buzz
          </button>
        </div>
      </header>
      <Dialog open={!!target} onOpenChange={(open) => !open && inspect(undefined)}>
        <DialogContent dir="rtl" className="max-h-[75dvh] overflow-auto">
          <DialogTitle>{target?.likes ? "الإعجابات" : "الرسالة الأصلية"}</DialogTitle>
          {target?.likes ? (
            <>
              {likes.isError
                ? likes.error.message
                : likes.isPending
                  ? "جارٍ التحميل…"
                  : likes.data.map((p) => <p key={p.id}>{p.name}</p>)}
              {target.offset > 0 && (
                <Button
                  variant="outline"
                  onClick={() => inspect({ ...target, offset: target.offset - 30 })}
                >
                  السابق
                </Button>
              )}
              {likes.data?.length === 30 && (
                <Button
                  variant="outline"
                  onClick={() => inspect({ ...target, offset: target.offset + 30 })}
                >
                  التالي
                </Button>
              )}
            </>
          ) : focusMessage.isError ? (
            focusMessage.error.message
          ) : focusMessage.isPending ? (
            "جارٍ التحميل…"
          ) : (
            focusMessage.data.map((m) => (
              <div className="whitespace-pre-wrap break-words" key={m.id}>
                <strong>{m.name}</strong>
                <p>{m.body}</p>
                {m.file_path && <Attachment message={m} />}
              </div>
            ))
          )}
        </DialogContent>
      </Dialog>
      {pinned.data?.map((m) => (
        <div key={m.id} className="qc-row qc-context mx-2">
          <Pin />
          <button
            className="truncate grow text-start"
            onClick={() => inspect({ message: m.id, likes: false, offset: 0 })}
          >
            {m.body || m.filename}
          </button>
          <button
            title="إلغاء التثبيت"
            onClick={() => act.mutate({ action: "highlight", message: m.id, value: false })}
          >
            <X />
          </button>
        </div>
      ))}
      <div className="qc-modes">
        {Object.entries({
          all: "الرسائل",
          stars: "المحفوظات",
          files: "الملفات",
          links: "الروابط",
          members: "الأعضاء",
        }).map(([key, t]) => (
          <button key={key} aria-pressed={mode === key} onClick={() => changeMode(key)}>
            {key === "stars" ? (
              <Bookmark />
            ) : key === "members" ? (
              <Users />
            ) : key === "links" ? (
              <Hash />
            ) : key === "files" ? (
              <FolderOpen />
            ) : null}
            {t}
          </button>
        ))}
      </div>
      {(searching || members) && (
        <div className="qc-search">
          <Search />
          <input
            autoFocus
            value={word}
            placeholder={members ? "بحث في الأعضاء" : "بحث بالنص أو اسم الملف"}
            onChange={(e) => {
              search(e.target.value);
              move(0);
            }}
          />
          <button title="إغلاق البحث" onClick={() => changeMode("all")}>
            <X />
          </button>
        </div>
      )}
      <div
        className="qc-scroll qc-messages"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 65;
          atBottom(near.current);
          if (near.current) jump(false);
        }}
      >
        {members ? (
          <div className="qc-people">
            {people.isError
              ? people.error.message
              : people.isPending
                ? "جارٍ التحميل…"
                : !people.data.length
                  ? "لا توجد نتائج"
                  : people.data.map((p) => (
                      <div className="qc-row" key={p.id}>
                        <span className="qc-avatar">{p.name?.[0] || "ز"}</span>
                        {p.name || "زميل"} {user === p.id ? " · أنت" : ""}
                      </div>
                    ))}
            <div>
              {offset > 0 && (
                <Button variant="outline" onClick={() => move(offset - 30)}>
                  السابق
                </Button>
              )}
              {people.data?.length === 30 && (
                <Button variant="outline" onClick={() => move(offset + 30)}>
                  التالي
                </Button>
              )}
            </div>
          </div>
        ) : log.isError ? (
          <div className="qc-status" role="alert">
            {log.error.message}
            <Button onClick={() => log.refetch()}>إعادة المحاولة</Button>
          </div>
        ) : log.isPending ? (
          <p className="qc-status">جارٍ التحميل…</p>
        ) : !rows.length ? (
          <p className="qc-status">
            {q || mode !== "all" ? "لا توجد نتائج" : "هذه بداية المحادثة. اكتب أول رسالة."}
          </p>
        ) : (
          <>
            {log.hasNextPage && (
              <Button
                variant="outline"
                className="mx-auto flex"
                disabled={log.isFetchingNextPage}
                onClick={() => log.fetchNextPage()}
              >
                رسائل أقدم
              </Button>
            )}
            {rows.map((m, i) => {
              const mine = m.author === user,
                date = new Date(m.sent).toLocaleDateString("ar-IQ", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                });
              return (
                <div key={m.id}>
                  {(!i ||
                    new Date(rows[i - 1].sent).toDateString() !==
                      new Date(m.sent).toDateString()) && <div className="qc-date">{date}</div>}
                  <div className="qc-line" data-mine={mine}>
                    <div className="qc-bubble" data-buzz={m.category === "buzz"}>
                      {!mine && <strong>{m.name || "زميل"}</strong>}
                      {(m.quote || m.quoted_file) && (
                        <blockquote>
                          <button
                            className="text-start"
                            onClick={() =>
                              m.reply && inspect({ message: m.reply, likes: false, offset: 0 })
                            }
                          >
                            {m.quote || m.quoted_file}
                          </button>
                        </blockquote>
                      )}
                      {m.category === "buzz" && <Zap />}
                      {m.body && <p dir="auto">{m.body}</p>}
                      {m.page_path && (
                        <div className="qc-card">
                          <Hash />
                          {pages.some((p) => p.to === m.page_path) ? (
                            <a href={m.page_path}>
                              فتح {pages.find((p) => p.to === m.page_path)?.label}
                            </a>
                          ) : (
                            "الصفحة خارج صلاحياتك"
                          )}
                        </div>
                      )}
                      {m.file_path && <Attachment message={m} />}
                      <footer>
                        <time>
                          {new Date(m.sent).toLocaleTimeString("ar-IQ", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                        {mine &&
                          (m.viewed ? (
                            <CheckCheck aria-label="قرأها عضو" />
                          ) : (
                            <Check aria-label="أرسلت" />
                          ))}
                        <span className="grow" />
                        {m.body && (
                          <button
                            title="نسخ"
                            onClick={() =>
                              navigator.clipboard.writeText(m.body).then(
                                () => toast.success("تم النسخ"),
                                () => toast.error("تعذر النسخ"),
                              )
                            }
                          >
                            <Copy />
                          </button>
                        )}
                        <button
                          title="رد"
                          onClick={() => {
                            setReply(m);
                            changeMode("all");
                          }}
                        >
                          <Reply />
                        </button>
                        <button
                          title={m.starred ? "إزالة من المحفوظات" : "حفظ الرسالة"}
                          disabled={act.isPending}
                          onClick={() =>
                            act.mutate({ action: "star", message: m.id, value: !m.starred })
                          }
                        >
                          <Bookmark fill={m.starred ? "currentColor" : "none"} />
                        </button>
                        <button
                          title={m.liked ? "إلغاء الإعجاب" : "إعجاب"}
                          disabled={act.isPending}
                          onClick={() =>
                            act.mutate({ action: "like", message: m.id, value: !m.liked })
                          }
                        >
                          <ThumbsUp fill={m.liked ? "currentColor" : "none"} />
                        </button>
                        {m.likes > 0 && (
                          <button
                            title="عرض الإعجابات"
                            onClick={() => inspect({ message: m.id, likes: true, offset: 0 })}
                          >
                            {m.likes}
                          </button>
                        )}
                        <button
                          title={m.pinned ? "إلغاء التثبيت" : "تثبيت الرسالة"}
                          disabled={act.isPending}
                          onClick={() =>
                            act.mutate({ action: "highlight", message: m.id, value: !m.pinned })
                          }
                        >
                          <Pin fill={m.pinned ? "currentColor" : "none"} />
                        </button>
                        {m.body && m.category !== "buzz" && <button title="طباعة الرسالة" aria-label="طباعة الرسالة" onClick={()=>setPaper(m)}><Printer/></button>}
                        {canTask && m.body && m.category !== "buzz" && (
                          <button
                            title="تحويل إلى مسودة مهمة"
                            onClick={() => {
                              sessionStorage.setItem("quick-chat:task:" + user, "draft");
                              sessionStorage.setItem("quick-chat:source:" + user, room+"#"+m.id);
                              location.assign("/tasks#quick-chat");
                            }}
                          >
                            <ListPlus />
                          </button>
                        )}
                      </footer>
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
      {down && (
        <button
          className="qc-down"
          onClick={() => {
            if (box.current) box.current.scrollTop = box.current.scrollHeight;
          }}
        >
          رسائل جديدة ↓
        </button>
      )}
      <Composer
        user={user}
        room={room}
        pages={pages}
        reply={reply}
        cancel={() => setReply(undefined)}
        sent={() => {
          near.current = true;
          changeMode("all");
          setReply(undefined);
          void refresh();
        }}
      />
    </article>
  );
}
function Attachment({ message: m }: { message: Message }) {
  const [url, set] = useState("");
  const file = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.storage
        .from("quick-chat")
        .createSignedUrl(m.file_path!, 300, { download: m.filename || true });
      if (error) throw error;
      return data.signedUrl;
    },
    onSuccess: set,
    onError: () => toast.error("تعذر فتح الملف"),
  });
  return (
    <div className="qc-attachment">
      {!url ? (
        <button disabled={file.isPending} onClick={() => file.mutate()}>
          <FileDown />
          {file.isPending ? "جارٍ الفتح…" : m.filename || "مرفق"}
        </button>
      ) : (
        <>
          {m.category === "voice" ? (
            <audio controls src={url} />
          ) : m.filename?.match(/\.(png|jpe?g|webp)$/i) ? (
            <img src={url} alt="معاينة المرفق" />
          ) : m.filename?.match(/\.(mp4|webm)$/i) ? (
            <video controls src={url} />
          ) : null}
          <a href={url} download={m.filename || true}>
            تنزيل الملف
          </a>
          <button onClick={() => set("")}>إغلاق</button>
        </>
      )}
    </div>
  );
}
