/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import bs58 from "bs58";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const env = (key: string) => process.env[key]?.trim() || "";
// The gateway mirrors the original loosely typed data access; the server client bypasses row rules.
export type DB = SupabaseClient<any, any, any>;
export const db = (): DB => supabaseAdmin as unknown as DB;

export class Fault extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
export function check<T>(result: { data: T; error: unknown }): NonNullable<T> {
  if (result.error || result.data == null) throw new Fault("database_unavailable", 503);
  return result.data as NonNullable<T>;
}
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
export const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { ...cors, "Cache-Control": "no-store" } });
export const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
export function publicKey(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 32 || value.length > 44) return false;
  try {
    return bs58.decode(value).length === 32;
  } catch {
    return false;
  }
}

/** Identifies the caller from their session token. Admin access needs a confirmed, named account with the admin role. */
export async function who(req: Request, store: DB, admin = false) {
  const jwt = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!jwt) throw new Fault("session_required", 401);
  const { data, error } = await store.auth.getUser(jwt);
  if (error || !data.user) throw new Fault("session_required", 401);
  if (admin) {
    if (data.user.is_anonymous || !data.user.email_confirmed_at) throw new Fault("admin_required", 403);
    // The role is checked as the caller, never with the privileged client.
    const caller = createClient(env("SUPABASE_URL"), env("SUPABASE_PUBLISHABLE_KEY"), {
      global: { headers: { Authorization: "Bearer " + jwt } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const role = await caller.rpc("has_role", { _user_id: data.user.id, _role: "admin" });
    if (role.error || role.data !== true) throw new Fault("admin_required", 403);
  }
  return data.user.id;
}
export async function readBody(request: Request, max = 6_000_000): Promise<any> {
  const reader = request.body?.getReader();
  if (!reader) throw new Fault("invalid_input");
  const decoded = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Fault("input_too_large", 413);
    }
    text += decoded.decode(value, { stream: true });
  }
  try {
    const value = JSON.parse(text + decoded.decode());
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new Fault("invalid_input");
  }
}
export async function external(url: string, options: RequestInit = {}, timeout = 7500) {
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(timeout)])
    : AbortSignal.timeout(timeout);
  try {
    const res = await fetch(url, { ...options, signal, redirect: "manual" });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Fault(res.status === 429 ? "provider_busy" : "provider_unavailable", 503);
    }
    return res;
  } catch (error) {
    if (error instanceof Fault) throw error;
    throw new Fault("provider_unavailable", 503);
  }
}
export async function rpc(method: string, params: unknown[]): Promise<any> {
  if (!env("HELIUS_API_KEY")) throw new Fault("helius_inactive", 503);
  const url = new URL("https://mainnet.helius-rpc.com/");
  url.searchParams.set("api-key", env("HELIUS_API_KEY"));
  const res = await external(url.href, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "hydra", method, params }),
  });
  const data: any = await res.json();
  if (data.error || !("result" in data)) throw new Fault("helius_unavailable", 503);
  return data.result;
}
export const solMint = "So11111111111111111111111111111111111111112";
export type Price = { usd: number; at: number; source: string };

async function jupiterPrice(mint: string, slot?: number): Promise<Price> {
  if (!env("JUPITER_API_KEY")) throw new Error();
  const currentSlot = slot ?? (await rpc("getSlot", [{ commitment: "confirmed" }]));
  const response = await external("https://api.jup.ag/price/v3?ids=" + mint, {
    headers: { "x-api-key": env("JUPITER_API_KEY") },
  });
  const row = ((await response.json()) as any)[mint];
  const ageSlots = currentSlot - Number(row?.blockId);
  const usd = Number(row?.usdPrice);
  // Require a recent on-chain observation, even if the HTTP response was served from cache.
  if (!Number.isFinite(ageSlots) || ageSlots < -32 || ageSlots > 120 || !Number.isFinite(usd) || usd <= 0)
    throw new Error();
  const blockTime = await rpc("getBlockTime", [row.blockId]);
  const at = Number(blockTime) * 1000;
  if (!Number.isFinite(at) || Date.now() - at > 120_000 || at > Date.now() + 5000) throw new Error();
  return { usd, at, source: "Jupiter" };
}
async function birdeyePrice(mint: string): Promise<Price> {
  if (!env("BIRDEYE_API_KEY")) throw new Error();
  const response = await external("https://public-api.birdeye.so/defi/price?address=" + mint, {
    headers: { "X-API-KEY": env("BIRDEYE_API_KEY"), "x-chain": "solana" },
  });
  const { data } = (await response.json()) as any;
  const at = Number(data?.updateUnixTime) * 1000;
  const usd = Number(data?.value);
  if (!Number.isFinite(at) || Date.now() - at > 120_000 || at > Date.now() + 5000 || !Number.isFinite(usd) || usd <= 0)
    throw new Error();
  return { usd, at, source: "Birdeye" };
}
/** Asks both price sources at once; a fresh Jupiter observation wins, a fresh Birdeye price is the fallback. */
export async function latestPrice(mint: string, slot?: number): Promise<Price> {
  if (!publicKey(mint)) throw new Fault("invalid_mint");
  const [primary, secondary] = await Promise.allSettled([jupiterPrice(mint, slot), birdeyePrice(mint)]);
  if (primary.status === "fulfilled") return primary.value;
  if (secondary.status === "fulfilled") return secondary.value;
  throw new Fault("price_unavailable", 503);
}

/** SOL/USD at a past moment: the one-minute close from several public exchanges asked at once, median of those that answer. */
export async function solPriceAt(timeMs: number): Promise<{ usd: number; at: number } | null> {
  const t = Math.floor(timeMs / 60_000) * 60;
  if (!Number.isFinite(t) || t <= 0 || t * 1000 > Date.now()) return null;
  const iso = (s: number) => new Date(s * 1000).toISOString();
  const get = async (url: string) =>
    (await external(url, { headers: { "User-Agent": "hydra-treasury", Accept: "application/json" } }, 5000)).json() as Promise<any>;
  const sources: Promise<number>[] = [
    get(`https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=60&start=${iso(t)}&end=${iso(t + 60)}`).then(
      (rows) => Number((rows as any[]).find((row) => row?.[0] === t)?.[4]),
    ),
    get(`https://api.binance.com/api/v3/klines?symbol=SOLUSDT&interval=1m&startTime=${t * 1000}&limit=1`).then((rows) =>
      rows?.[0]?.[0] === t * 1000 ? Number(rows[0][4]) : NaN,
    ),
    get(`https://www.okx.com/api/v5/market/history-candles?instId=SOL-USDT&bar=1m&after=${(t + 60) * 1000}&limit=1`).then((body) =>
      Number(body?.data?.[0]?.[0]) === t * 1000 ? Number(body.data[0][4]) : NaN,
    ),
    get(`https://www.bitstamp.net/api/v2/ohlc/solusd/?step=60&limit=1&start=${t}`).then((body) =>
      Number(body?.data?.ohlc?.[0]?.timestamp) === t ? Number(body.data.ohlc[0].close) : NaN,
    ),
  ];
  const settled = await Promise.allSettled(sources);
  const values = settled
    .flatMap((item) => (item.status === "fulfilled" && Number.isFinite(item.value) && item.value > 0 ? [item.value] : []))
    .sort((a, b) => a - b);
  if (!values.length) return null;
  const middle = Math.floor(values.length / 2);
  const usd = values.length % 2 ? values[middle]! : (values[middle - 1]! + values[middle]!) / 2;
  return { usd, at: t * 1000 };
}

export async function holdingValue(wallet: string, mint: string) {
  if (!publicKey(mint)) throw new Fault("mint_unconfigured", 503);
  const rows = await rpc("getTokenAccountsByOwner", [wallet, { mint }, { encoding: "jsonParsed", commitment: "finalized" }]);
  if (!Array.isArray(rows?.value)) throw new Fault("helius_unavailable", 503);
  if (!rows.value.length) return { usd: 0, until: new Date(Date.now() + 25_000).toISOString() };
  const price = await latestPrice(mint);
  let amount = 0n;
  let decimals: number | undefined;
  for (const row of rows.value) {
    const entry = row.account?.data?.parsed?.info;
    const token = entry?.tokenAmount;
    if (
      entry?.mint !== mint ||
      entry.owner !== wallet ||
      !/^\d{1,24}$/.test(token?.amount) ||
      !Number.isInteger(token?.decimals) ||
      token.decimals < 0 ||
      token.decimals > 18 ||
      (decimals !== undefined && token.decimals !== decimals)
    )
      throw new Fault("invalid_token_account", 503);
    decimals = token.decimals;
    amount += BigInt(token.amount);
  }
  const usd = (Number(amount) * price.usd) / 10 ** (decimals ?? 0);
  if (!Number.isFinite(usd)) throw new Fault("invalid_token_account", 503);
  return { usd, until: new Date(Math.min(Date.now() + 25_000, price.at + 120_000)).toISOString() };
}
export async function config(store: DB): Promise<any> {
  const { revision } = check(await store.from("status_revision").select("revision").single());
  const row = check(await store.from("config").select("*").single());
  return {
    ...row,
    revision,
    token_ca: row.token_ca ?? env("TOKEN_CA"),
    rewards_wallet: row.rewards_wallet ?? env("REWARDS_WALLET_ADDRESS"),
    x_url: row.x_url ?? env("X_HANDLE_URL"),
    buy_url: row.buy_url ?? env("BUY_URL"),
  };
}
export function log(route: string, error: unknown) {
  const code = error instanceof Fault ? error.code : "internal_error";
  console.error(JSON.stringify({ component: "hydra", route, code }));
}
