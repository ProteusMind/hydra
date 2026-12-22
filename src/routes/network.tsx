import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { NetworkPage } from "@/components/hydra/pages";
import { networkQuery } from "@/lib/hydra/queries";

export const Route = createFileRoute("/network")({
  head: () => ({
    meta: [
      { title: "HYDRA Network — verified funding and infrastructure" },
      { name: "description", content: "Follow HYDRA's verified creator rewards, treasury allocation, confirmed expenses and deployed infrastructure." },
      { property: "og:title", content: "HYDRA Network" },
      { property: "og:description", content: "Verified funding, live infrastructure and the path to distributed intelligence." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(networkQuery),
  component: NetworkPage,
  errorComponent: (_props: ErrorComponentProps) => (
    <div className="page-content"><div className="notice" role="alert">The network figures could not be loaded. Try again shortly.</div></div>
  ),
  notFoundComponent: () => <div className="page-content"><p className="muted">This page does not exist.</p></div>,
});
