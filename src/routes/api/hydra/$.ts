import { createFileRoute } from "@tanstack/react-router";

// The HYDRA gateway: status, health, network, admin, wallet verification, generation (streamed) and cancel.
// Every private handler checks the caller's session token itself.
async function run({ request, params }: { request: Request; params: { _splat?: string } }) {
  const { handle } = await import("@/lib/hydra/gateway.server");
  return handle(request, params._splat?.split("/").filter(Boolean).at(-1) || "status");
}

export const Route = createFileRoute("/api/hydra/$")({
  server: { handlers: { GET: run, POST: run, OPTIONS: run } },
});
