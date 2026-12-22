import { createFileRoute } from "@tanstack/react-router";
import { ChatPage } from "@/components/hydra/chat";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "HYDRA — Many heads. One intelligence." },
      { name: "description", content: "HYDRA is a community-funded AI workspace built on Solana. Chat, research, build and generate images." },
      { property: "og:title", content: "HYDRA — Many heads. One intelligence." },
      { property: "og:description", content: "A community-funded AI workspace built on Solana." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ChatPage,
});
