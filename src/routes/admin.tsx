import { createFileRoute } from "@tanstack/react-router";
import { Admin } from "@/components/hydra/pages";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "HYDRA — Workspace controls" },
      { name: "description", content: "Private administration for the HYDRA workspace." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "HYDRA — Workspace controls" },
      { property: "og:description", content: "Private administration for the HYDRA workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Admin,
});
