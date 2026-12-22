import { createServerFn } from "@tanstack/react-start";

export const getStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { loadStatus } = await import("./gateway.server");
  return loadStatus();
});

export const getNetwork = createServerFn({ method: "GET" }).handler(async () => {
  const { loadNetwork } = await import("./gateway.server");
  return loadNetwork();
});
