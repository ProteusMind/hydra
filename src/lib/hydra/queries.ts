import { queryOptions } from "@tanstack/react-query";
import { getNetwork, getStatus } from "./public.functions";

export const statusQuery = queryOptions({
  queryKey: ["hydra", "status"],
  queryFn: () => getStatus(),
  staleTime: 5_000,
});
export const networkQuery = queryOptions({
  queryKey: ["hydra", "network"],
  queryFn: () => getNetwork(),
  staleTime: 5_000,
});
