import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { QuickChat } from "@/components/chat/QuickChat";

export const Route = createFileRoute("/_authenticated/quick-chat")({
  head: () => ({ meta: [{ title: "Quick Chat · المراسلات" }] }),
  validateSearch: (s: Record<string, unknown>): { c?: string } =>
    typeof s.c === "string" && /^[0-9a-f-]{36}$/i.test(s.c) ? { c: s.c } : {},
  component: ChatPage,
});
function ChatPage() {
  const { user, permissionsLoading, canAccessSection, canCreateTasks } = useAuth();
  const { c } = Route.useSearch(),
    navigate = Route.useNavigate();
  if (permissionsLoading) return <p role="status">جارٍ التحقق من الصلاحيات…</p>;
  if (!user || !canAccessSection("/quick-chat"))
    return <p role="alert">ليست لديك صلاحية المراسلات</p>;
  return (
    <QuickChat
      key={user.id}
      canTask={canCreateTasks}
      user={user.id}
      room={c}
      select={(id) => void navigate({ search: id ? { c: id } : {} })}
    />
  );
}
