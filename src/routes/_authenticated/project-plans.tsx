import { createFileRoute, redirect } from "@tanstack/react-router";
import { ui } from "@/lib/ui-language";
import { supabase } from "@/integrations/supabase/client";
import PlanningPage from "@/components/ProjectPlansPage";

export const Route = createFileRoute("/_authenticated/project-plans")({
  beforeLoad: async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw redirect({ to: "/auth" });
    return { requestUserId: auth.user.id };
  },
  head: () => ({
    meta: [
      { title: ui("خطط المشاريع") },
      {
        name: "description",
        content: "إنشاء مواقع العمل وتحديد كود التكلفة CTR لكل موقع وربط الموظفين به.",
      },
      { property: "og:title", content: "خطط المشاريع" },
      { property: "og:description", content: "إدارة طلبات خطط المشاريع واعتمادها." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <PlanningPage userId={Route.useRouteContext().requestUserId} />,
});
