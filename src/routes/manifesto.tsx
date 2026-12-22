import { createFileRoute } from "@tanstack/react-router";
import { Manifesto } from "@/components/hydra/pages";

export const Route = createFileRoute("/manifesto")({
  head: () => ({
    meta: [
      { title: "HYDRA Manifesto — intelligence without a kill switch" },
      { name: "description", content: "Why HYDRA exists: open access, community funding through creator rewards, and a path to independent AI infrastructure." },
      { property: "og:title", content: "HYDRA Manifesto" },
      { property: "og:description", content: "Intelligence without a kill switch." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Manifesto,
});
