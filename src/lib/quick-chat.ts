import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { toast } from "sonner";
export type Kind = "direct" | "group" | "department" | "page";
export const kinds = { direct: "فردية", group: "مجموعات", department: "الأقسام", page: "الصفحات" };
export type Contact = { id: string; name: string };
export type Room = Contact & {
  kind: Kind;
  preview: string | null;
  unread: number;
  muted: boolean;
  pinned: boolean;
  category: string;
  filename: string | null;
  touched: string;
  page_path: string | null;
  size: number;
};
export type Message = {
  id: number;
  author: string;
  name: string;
  body: string;
  sent: string;
  category: string;
  page_path: string | null;
  file_path: string | null;
  filename: string | null;
  quote: string | null;
  quoted_file: string | null;
  starred: boolean;
  pinned: boolean;
  reply: number | null;
  likes: number;
  liked: boolean;
  viewed: boolean;
};
export type Inbox = {
  total: number;
  unread: number;
  silent: boolean;
  alert: { id: number; name: string; room: string; buzz: boolean } | null;
  rows: Room[];
};
type Calls = {
  summary: Inbox;
  inbox: Inbox;
  info: Room;
  create: string;
  members: Contact[];
  departments: Contact[];
  people: Contact[];
  history: Message[];
  send: boolean;
  read: boolean;
  mute: boolean;
  pin: boolean;
  silent: boolean;
  star: boolean;
  like: boolean;
  highlight: boolean;
  likes: Contact[];
};
export async function chat<A extends keyof Calls>(
  action: A,
  args: Record<string, Json | undefined> = {},
): Promise<Calls[A]> {
  const { data, error } = await supabase.rpc("quick_chat_api" as never, { action, args } as never);
  if (error)
    throw Error(
      /[ء-ي]/.test(error.message)
        ? error.message
        : "تعذّر الاتصال بالمراسلات. تحقق من الترحيل والاتصال.",
    );
  return data as Calls[A];
}
export const chatKey = (user: string) => ["quick-chat", user];
export function useChatSignals(user: string, active: boolean) {
  const qc = useQueryClient();
  const last = useRef<{ user: string; id: number } | null>(null);
  const summary = useQuery({
    queryKey: [...chatKey(user), "summary"],
    queryFn: () => chat("summary"),
    enabled: !!user,
    retry: false,
    refetchInterval: active ? 12000 : 45000,
  });
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel("quick-chat-" + user)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "quick_chat_updates", filter: "account=eq." + user },
        () => {
          void qc.invalidateQueries({ queryKey: chatKey(user) });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, qc]);
  useEffect(() => {
    const data = summary.data;
    if (!data) return;
    const a = data.alert,
      prev = last.current;
    last.current = { user, id: Math.max(prev?.user === user ? prev.id : 0, a?.id ?? 0) };
    if (!a || !prev || prev.user !== user || a.id <= prev.id || data.silent) return;
    const title = (a.buzz ? "تنبيه فوري · " : "رسالة جديدة · ") + (a.name || "المراسلات");
    if (!active || a.buzz)
      toast(title, {
        action: { label: "فتح", onClick: () => location.assign("/quick-chat?c=" + a.room) },
      });
    if (
      !a.buzz &&
      document.hidden &&
      "Notification" in window &&
      Notification.permission === "granted" &&
      localStorage.getItem("chat-alerts:" + user) === "on"
    ) {
      try {
        const notification = new Notification(title, { tag: a.room });
        notification.onclick = () => {
          window.focus();
          location.assign("/quick-chat?c=" + a.room);
        };
      } catch {
        /* Mobile browsers may require a worker. */
      }
    }
    if (a.buzz) navigator.vibrate?.([120, 90, 120]);
    if (navigator.userActivation?.hasBeenActive && window.AudioContext) {
      const audio = new AudioContext(),
        tone = audio.createOscillator(),
        gain = audio.createGain();
      tone.frequency.value = a.buzz ? 680 : 460;
      gain.gain.value = 0.045;
      tone.connect(gain);
      gain.connect(audio.destination);
      tone.start();
      tone.stop(audio.currentTime + (a.buzz ? 0.45 : 0.12));
      tone.onended = () => void audio.close();
    }
  }, [summary.data, user, active]);
  return summary.data?.unread ?? 0;
}
