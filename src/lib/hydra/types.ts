import type { Access } from "./catalog";

export type Status = {
  access: Access;
  launchAt: string | null;
  autoHolders: boolean;
  minimum: number;
  mint: string;
  xUrl: string;
  buyUrl: string;
  turnstile: boolean;
  siteKey: string;
  provider: string;
  models: string[];
  native: string[];
  modes: { id: string; enabled: boolean }[];
};
export const emptyStatus: Status = {
  access: "PUBLIC",
  launchAt: null,
  autoHolders: false,
  minimum: 20,
  mint: "",
  xUrl: "",
  buyUrl: "",
  turnstile: false,
  siteKey: "",
  provider: "inactive",
  models: [],
  native: [],
  modes: [],
};
export type Deployment = {
  id: string;
  milestone: number;
  name: string;
  evidence: string;
  compute_node: boolean;
  active?: boolean;
  verified_at: string;
};
export type TreasuryHealth = { last_success: string | null; last_error: string | null } | null;
export type NetworkData = {
  totalRequests: number;
  totals: Record<string, number | null>;
  deployments: Deployment[];
  rewards: { signature: string; block_time: string; lamports: number; sol_usd: number | null }[];
  runway: number | null;
  remaining: number | null;
  treasury: TreasuryHealth;
};
