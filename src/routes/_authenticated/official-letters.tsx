import { createFileRoute } from "@tanstack/react-router";
import { OfficialLetters } from "@/components/OfficialLetters";
export const Route = createFileRoute("/_authenticated/official-letters")({
  head: () => ({ meta: [{ title: "الكتب والموافقات الإلكترونية" }] }),
  component: () => <OfficialLetters />,
});
