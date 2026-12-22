import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AtSign, Hash, Mic, Paperclip, Send, Smile, Square, X } from "lucide-react";
import { toast } from "sonner";
import { useDebouncedValue } from "@/hooks/use-directory-search";
import { supabase } from "@/integrations/supabase/client";
import { chat, chatKey, type Message } from "@/lib/quick-chat";
type Page = { to: string; label: string };
type FileDraft = { file: File; voice: boolean };
const max = 20 * 1024 * 1024;
export function Composer({
  user,
  room,
  pages,
  reply,
  cancel,
  sent,
}: {
  user: string;
  room: string;
  pages: Page[];
  reply?: Message;
  cancel: () => void;
  sent: () => void;
}) {
  const key = "quick-chat:draft:" + user + ":" + room;
  const [body, write] = useState(() => sessionStorage.getItem(key) ?? ""),
    [file, attach] = useState<FileDraft>(),
    [link, share] = useState<Page>(),
    [tool, show] = useState(""),
    [query, search] = useState("");
  const [recording, record] = useState(false),
    recorder = useRef<MediaRecorder | null>(null),
    [seconds, tick] = useState(0);
  const input = useRef<HTMLInputElement>(null),
    field = useRef<HTMLTextAreaElement>(null),
    live = useRef(true);
  const attempt = useRef<{ nonce: string; uploaded: boolean } | null>(null);
  const qc = useQueryClient();
  const q = useDebouncedValue(query.trim());
  const path =
    tool === "tasks"
      ? "/tasks"
      : tool === "sites"
        ? "/projects"
        : tool === "tickets"
          ? "/safety"
          : "";
  const members = useQuery({
    queryKey: [...chatKey(user), room, "mention", q],
    enabled: tool === "@",
    queryFn: () => chat("members", { room, q }),
  });
  const cards = useQuery({
    queryKey: ["chat-share", user, tool, q],
    enabled: !!path && pages.some((p) => p.to === path),
    queryFn: async () => {
      if (tool === "tasks") {
        const r = await supabase
          .from("employee_tasks")
          .select("id,title")
          .is("archived_at", null)
          .ilike("title", "%" + q + "%")
          .order("created_at", { ascending: false })
          .limit(15);
        if (r.error) throw r.error;
        return r.data.map((t) => "مهمة · " + t.title);
      }
      if (tool === "sites") {
        const r = await supabase
          .from("sites")
          .select("id,name")
          .ilike("name", "%" + q + "%")
          .order("name")
          .limit(15);
        if (r.error) throw r.error;
        return r.data.map((t) => "مشروع · " + t.name);
      }
      const r = await supabase
        .from("department_tickets")
        .select("ticket_no,subject")
        .ilike("subject", "%" + q + "%")
        .order("created_at", { ascending: false })
        .limit(15);
      if (r.error) throw r.error;
      return r.data.map((t) => "تذكرة " + t.ticket_no + " · " + t.subject);
    },
  });
  function change(text: string) {
    write(text);
    attempt.current = null;
    if (text) sessionStorage.setItem(key, text);
    else sessionStorage.removeItem(key);
  }
  function tools(t: string) {
    show(t);
    search("");
  }
  function setFile(f?: File, voice = false) {
    if (f && f.size > max) return toast.error("الحد الأقصى ٢٠ ميغابايت");
    if (f && !voice && !/\.(png|jpe?g|webp|mp4|webm|mp3|pdf|docx?|xlsx?)$/i.test(f.name))
      return toast.error("صيغة غير مدعومة");
    attempt.current = null;
    attach(f ? { file: f, voice } : undefined);
    if (f) share(undefined);
    tools("");
  }
  function card(p?: Page) {
    attempt.current = null;
    share(p);
    if (p) attach(undefined);
    tools("");
    field.current?.focus();
  }
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      const r = recorder.current;
      if (r) {
        r.onstop = null;
        r.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);
  useEffect(() => {
    attempt.current = null;
    if (reply) field.current?.focus();
  }, [reply]);
  useEffect(() => {
    if (!recording) return;
    const interval = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(interval);
  }, [recording]);
  async function voice() {
    if (recorder.current) {
      if (recorder.current.state === "recording") recorder.current.stop();
      return;
    }
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!live.current || recorder.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream),
        chunks: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      const timeout = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 120000);
      r.onstop = () => {
        clearTimeout(timeout);
        r.stream.getTracks().forEach((t) => t.stop());
        recorder.current = null;
        record(false);
        const mime = r.mimeType.split(";")[0] || "audio/webm";
        if (live.current && chunks.length)
          setFile(new File(chunks, "تسجيل صوتي." + mime.split("/")[1], { type: mime }), true);
      };
      r.start();
      recorder.current = r;
      tick(0);
      record(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      toast.error("تعذر التسجيل. تحقق من إذن الميكروفون ودعم المتصفح.");
    }
  }
  const send = useMutation({
    mutationFn: async () => {
      const job = attempt.current ?? { nonce: crypto.randomUUID(), uploaded: false };
      attempt.current = job;
      const path = file ? room + "/" + user + "/" + job.nonce : undefined;
      if (file && path && !job.uploaded) {
        const r = await supabase.storage
          .from("quick-chat")
          .upload(path, file.file, { contentType: file.file.type });
        if (r.error) throw Error("تعذر رفع المرفق. تحقق من الحجم والصيغة والاتصال.");
        job.uploaded = true;
      }
      await chat("send", {
        room,
        nonce: job.nonce,
        kind: file ? (file.voice ? "voice" : "file") : link ? "card" : "text",
        message: reply?.id,
        body: link ? [link.label, body.trim()].filter(Boolean).join("\n") : body.trim(),
        page: link?.to,
        path,
        filename: file?.file.name,
      });
    },
    onSuccess: () => {
      sessionStorage.removeItem(key);
      if (live.current) {
        change("");
        setFile();
        card();
        sent();
      } else void qc.invalidateQueries({ queryKey: chatKey(user) });
    },
    onError: (e) => toast.error(e.message),
  });
  function submit() {
    if (!send.isPending && !recording && (body.trim() || link || file)) send.mutate();
  }
  function insert(t: string) {
    change(body.replace(/[@#]$/, "") + t + " ");
    tools("");
    field.current?.focus();
  }
  return (
    <fieldset className="qc-compose" disabled={send.isPending}>
      {reply && (
        <div className="qc-row qc-context">
          <span className="truncate grow">
            رد على {reply.name} · {reply.body || reply.filename}
          </span>
          <button title="إلغاء الرد" onClick={cancel}>
            <X />
          </button>
        </div>
      )}
      {(file || link) && (
        <div className="qc-row qc-context">
          <span className="truncate grow">{file?.file.name ?? link?.label}</span>
          <button
            title="إزالة"
            onClick={() => {
              setFile();
              card();
            }}
          >
            <X />
          </button>
        </div>
      )}
      {tool && (
        <div className="qc-picker">
          <div className="qc-row">
            <b>
              {tool === "@"
                ? "إشارة إلى عضو"
                : tool === "emoji"
                  ? "رموز تعبيرية"
                  : "مشاركة من النظام"}
            </b>
            <button title="إغلاق" onClick={() => tools("")}>
              <X />
            </button>
          </div>
          {tool === "emoji" ? (
            <div className="flex flex-wrap">
              {"👍 ✅ 🙏 ❤️ 👋 💡 👏 😄 🎉 📌 🚧 ⚠️ 🤝 📎 ⏳ 👀".split(" ").map((t) => (
                <button key={t} onClick={() => insert(t)}>
                  {t}
                </button>
              ))}
            </div>
          ) : (
            <>
              {tool !== "@" && (
                <div className="flex flex-wrap">
                  {[
                    ["#", "الصفحات", ""],
                    ["tasks", "المهام", "/tasks"],
                    ["sites", "المشاريع", "/projects"],
                    ["tickets", "التذاكر", "/safety"],
                  ]
                    .filter(([, , p]) => !p || pages.some((x) => x.to === p))
                    .map(([k, t]) => (
                      <button key={k} aria-pressed={tool === k} onClick={() => tools(k)}>
                        {t}
                      </button>
                    ))}
                </div>
              )}
              <input
                autoFocus
                value={query}
                placeholder="ابحث بالاسم…"
                onChange={(e) => search(e.target.value)}
              />
              {tool === "@" ? (
                members.isPending ? (
                  "جارٍ البحث…"
                ) : members.isError ? (
                  "تعذر جلب الأعضاء"
                ) : !members.data.length ? (
                  "لا توجد نتائج"
                ) : (
                  members.data.map((m) => (
                    <button key={m.id} onClick={() => insert("@" + m.name)}>
                      {m.name}
                    </button>
                  ))
                )
              ) : path ? (
                <>
                  <small>
                    سيظهر عنوان السجل لكل الأعضاء. يفتح الرابط الصفحة حسب صلاحيات المستلم.
                  </small>
                  {cards.isError
                    ? "تعذر البحث"
                    : cards.isPending
                      ? "جارٍ البحث…"
                      : !cards.data.length
                        ? "لا توجد نتائج"
                        : cards.data.map((label, i) => (
                            <button key={i} onClick={() => card({ to: path, label })}>
                              {label}
                            </button>
                          ))}
                </>
              ) : (
                pages
                  .filter((p) => p.label.includes(query))
                  .map((p) => (
                    <button key={p.to} onClick={() => card(p)}>
                      {p.label}
                    </button>
                  ))
              )}
            </>
          )}
        </div>
      )}
      <div className="qc-input">
        <input
          ref={input}
          hidden
          type="file"
          accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.mp4,.webm,.mp3"
          onChange={(e) => {
            if (e.target.files?.[0]) setFile(e.target.files[0]);
            e.target.value = "";
          }}
        />
        <button
          className="qc-tool"
          title="إرفاق ملف"
          disabled={recording}
          onClick={() => input.current?.click()}
        >
          <Paperclip />
        </button>
        <textarea
          ref={field}
          rows={2}
          maxLength={5800}
          placeholder="اكتب رسالة… "
          value={body}
          onPaste={(e) => {
            const f = e.clipboardData.files[0];
            if (f && !recording) {
              e.preventDefault();
              setFile(f);
            }
          }}
          onChange={(e) => {
            const t = e.target.value;
            change(t);
            if (/(^|\s)[@#]$/.test(t)) tools(t.slice(-1));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button
          title="إرسال"
          className="qc-send"
          disabled={recording || (!file && !link && !body.trim())}
          onClick={submit}
        >
          <Send />
        </button>
      </div>
      <div className="qc-row">
        <button title="إشارة لعضو" className="qc-tool" onClick={() => tools("@")}>
          <AtSign />
        </button>
        <button title="بطاقة نظام" className="qc-tool" onClick={() => tools("#")}>
          <Hash />
        </button>
        <button title="رموز" className="qc-tool" onClick={() => tools("emoji")}>
          <Smile />
        </button>
        <small className="grow text-center">
          {recording
            ? "جارٍ التسجيل · " + seconds + " ث"
            : send.isPending
              ? "جارٍ الإرسال…"
              : body
                ? "مسودة في هذا التبويب"
                : "Shift + Enter لسطر جديد"}
        </small>
        <button
          className="qc-tool"
          title={recording ? "إيقاف التسجيل" : "تسجيل صوتي"}
          onClick={voice}
        >
          {recording ? <Square className="text-destructive" /> : <Mic />}
        </button>
      </div>
    </fieldset>
  );
}
