/* eslint-disable @typescript-eslint/no-explicit-any */
import bs58 from "bs58";
import { modes, type Access } from "./catalog";
import { actualCost, nativeKind, openai, reserveCost, supports, type Turn } from "./provider.server";
import {
  check, config, cors, db, env, external, Fault, holdingValue, json, latestPrice, log, publicKey, readBody, rpc, solMint, uuid, who,
  type DB,
} from "./services.server";
import type { NetworkData, Status } from "./types";

const encoder = new TextEncoder();
const iso = () => new Date().toISOString();
const maxPrompt = 16_000;
const pricesConfigured = () => !!(env("JUPITER_API_KEY") || env("BIRDEYE_API_KEY"));

async function availability() {
  try {
    return { models: await openai.discover(), provider: env("OPENAI_API_KEY") ? "ready" : "inactive" };
  } catch {
    return { models: [] as string[], provider: "unreachable" };
  }
}

function ruleFor(c: any, id: string) {
  const mode = modes.find((entry) => entry.id === id);
  if (!mode) {
    const model = id.startsWith("openai:") ? id.slice(7) : "";
    const kind = nativeKind(model);
    return kind && { model, kind, instructions: modes[0].instructions as string, enabled: c.model_routes[id]?.enabled !== false };
  }
  const rule = c.model_routes[id];
  const model: string = rule?.model ?? mode.model;
  const enabled: boolean = rule?.enabled !== false && (mode.kind !== "market" || (!!env("HELIUS_API_KEY") && pricesConfigured()));
  return { model, enabled, kind: mode.kind, instructions: mode.instructions as string };
}

function safeLink(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}
// Links to stored images are handed to the browser, so they use the browser-facing backend address.
function browserUrl(value: string) {
  const internal = env("SUPABASE_URL").replace(/\/+$/, "");
  const external = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  return internal && external && internal !== external && value.startsWith(internal + "/") ? external + value.slice(internal.length) : value;
}

export async function publicStatus(store: DB): Promise<Status> {
  const c = await config(store);
  const access = check(await store.rpc("current_access")) as Access;
  const { models, provider } = await availability();
  return {
    access,
    launchAt: c.launch_at,
    autoHolders: c.auto_holders && !c.access_override && !c.paused,
    minimum: Number(c.minimum_usd),
    mint: publicKey(c.token_ca) ? c.token_ca : "",
    xUrl: safeLink(c.x_url),
    buyUrl: safeLink(c.buy_url),
    turnstile: c.turnstile,
    siteKey: c.turnstile ? env("TURNSTILE_SITE_KEY") : "",
    provider,
    models,
    modes: modes.map(({ id }) => {
      const rule = ruleFor(c, id);
      return { id, enabled: !!rule && rule.enabled && models.includes(rule.model) && supports(rule.model, rule.kind) };
    }),
    native: models.filter((model) => {
      const rule = ruleFor(c, "openai:" + model);
      return !!rule && rule.enabled;
    }),
  };
}

async function wallet(req: Request, store: DB, route: string) {
  const user = await who(req, store);
  const body = await readBody(req, 12_000);
  if (route === "disconnect") {
    const result = await store.from("wallet_sessions").delete().eq("user_id", user);
    if (result.error) throw new Fault("database_unavailable", 503);
    return json({ ok: true });
  }
  if (route === "challenge") {
    if (!publicKey(body.wallet)) throw new Fault("invalid_wallet");
    const active = await store.from("wallet_challenges").select("id", { count: "exact", head: true }).eq("user_id", user).gt("expires_at", iso());
    if (active.error) throw new Fault("database_unavailable", 503);
    if ((active.count ?? 0) >= 5) throw new Fault("rate_limit", 429);
    const id = crypto.randomUUID();
    const expiry = new Date(Date.now() + 300_000).toISOString();
    const audience = env("HYDRA_ORIGIN") || new URL(req.url).origin;
    const message = [
      "HYDRA wallet verification", "Audience: " + audience, "Wallet: " + body.wallet, "Nonce: " + id,
      "Expires: " + expiry, "This signature verifies ownership only.",
    ].join("\n");
    check(await store.from("wallet_challenges").insert({ id, user_id: user, wallet: body.wallet, message, expires_at: expiry }).select("id").single());
    return json({ id, message });
  }
  if (route === "verify") {
    if (!uuid(body.id) || !publicKey(body.wallet) || typeof body.signature !== "string" || body.signature.length > 100)
      throw new Fault("invalid_signature");
    const result = await store.from("wallet_challenges").select("message").eq("id", body.id).eq("user_id", user).eq("wallet", body.wallet)
      .is("consumed_at", null).gt("expires_at", iso()).maybeSingle();
    if (result.error || !result.data) throw new Fault("challenge_expired", 401);
    let signature: Uint8Array;
    try {
      signature = bs58.decode(body.signature);
    } catch {
      throw new Fault("invalid_signature", 401);
    }
    const key = await crypto.subtle.importKey("raw", Uint8Array.from(bs58.decode(body.wallet)), { name: "Ed25519" }, false, ["verify"]);
    if (signature.length !== 64 || !(await crypto.subtle.verify("Ed25519", key, Uint8Array.from(signature), encoder.encode(result.data.message)))) {
      throw new Fault("invalid_signature", 401);
    }
    if (!check(await store.rpc("consume_challenge", { p_id: body.id, p_user: user, p_wallet: body.wallet }))) throw new Fault("challenge_expired", 401);
    check(
      await store.from("wallet_sessions")
        .upsert({ user_id: user, wallet: body.wallet, wallet_until: new Date(Date.now() + 86_400_000).toISOString(), verified_usd: null, holder_mint: null, holder_until: null })
        .select("user_id").single(),
    );
  }
  const result = await store.from("wallet_sessions").select("*").eq("user_id", user).gt("wallet_until", iso()).maybeSingle();
  if (result.error) throw new Fault("database_unavailable", 503);
  return json({ wallet: result.data?.wallet ?? null });
}

async function verifyCaptcha(value: unknown, enabled: boolean) {
  if (!enabled) return false;
  if (!env("TURNSTILE_SECRET_KEY") || typeof value !== "string" || value.length > 2048 || !value) throw new Fault("turnstile_required", 403);
  const reply = await external("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env("TURNSTILE_SECRET_KEY"), response: value }),
  });
  const verified: any = await reply.json();
  if (!verified.success || verified.action !== "generate" || (env("HYDRA_ORIGIN") && verified.hostname !== new URL(env("HYDRA_ORIGIN")).hostname))
    throw new Fault("turnstile_required", 403);
  return true;
}

type Attachment = { name: string; content: string; kind: "text" | "image" };
function attachments(value: unknown): Attachment[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 4) throw new Fault("input_too_large", 413);
  for (const item of value) {
    if (!item || typeof item.name !== "string" || item.name.length > 160 || typeof item.content !== "string") throw new Fault("invalid_input");
    if (item.kind === "text" && encoder.encode(item.content).length <= 24_000) continue;
    if (item.kind === "image" && item.content.length <= 1_300_000 && /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(item.content)) continue;
    throw new Fault("invalid_attachment", 413);
  }
  return value;
}

/** The address the hosting edge saw; a shared bucket is used when it is unavailable. */
function callerAddress(req: Request) {
  return req.headers.get("cf-connecting-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

async function generate(req: Request, store: DB) {
  const user = await who(req, store);
  const body = await readBody(req);
  if (!uuid(body.id) || (body.chat != null && !uuid(body.chat)) || typeof body.mode !== "string" ||
    typeof body.prompt !== "string" || encoder.encode(body.prompt).length > maxPrompt) throw new Fault("invalid_input");
  const c = await config(store);
  const rule = ruleFor(c, body.mode);
  if (!rule || !rule.enabled) throw new Fault("mode_inactive", 503);
  const files = attachments(body.attachments);
  const images = files.filter((item) => item.kind === "image");
  if (images.length && rule.kind !== "vision") throw new Fault("vision_required");
  if (rule.kind === "image" && files.length) throw new Fault("invalid_attachment");
  let prompt: string = body.prompt.trim();
  if (!prompt && !files.length && !body.regenerate) throw new Fault("invalid_input");
  let context: string = files.filter((item) => item.kind === "text").map((item) => JSON.stringify({ untrusted_document: item.name, text: item.content })).join("\n");
  if (encoder.encode(context).length > 48_000) throw new Fault("input_too_large", 413);
  let replaces: string | null = null;
  const chat: string = body.chat ?? crypto.randomUUID();
  let input: Turn[] = [];
  if (body.chat) {
    const owned = await store.from("chats").select("id").eq("id", chat).eq("user_id", user).maybeSingle();
    if (owned.error || !owned.data) throw new Fault("chat_not_found", 404);
    let history: any[] = check(await store.from("messages").select("id,role,content,context_text").eq("chat_id", chat)
      .order("created_at", { ascending: false }).limit(18));
    if (body.regenerate) {
      const lastUser = history.findIndex((row) => row.role === "user");
      if (lastUser < 0 || history[0]?.role !== "assistant" || lastUser !== 1) throw new Fault("regenerate_unavailable");
      replaces = history[0].id;
      prompt = history[lastUser].content;
      context = history[lastUser].context_text ?? "";
      history = history.slice(lastUser + 1);
    }
    let historyBytes = 0;
    for (const line of history) {
      const content = line.content + (line.context_text ? "\n" + line.context_text : "");
      historyBytes += encoder.encode(content).length;
      if (historyBytes > 24_000) break;
      input.unshift({ role: line.role, content });
    }
  } else if (body.regenerate) throw new Fault("regenerate_unavailable");
  if (!prompt) prompt = "Analyze the attached files.";
  const snapshot = await store.from("wallet_sessions").select("*").eq("user_id", user).gt("wallet_until", iso()).maybeSingle();
  if (snapshot.error) throw new Fault("database_unavailable", 503);
  const w = snapshot.data;
  const access = check(await store.rpc("current_access"));
  if (access === "PAUSED") throw new Fault("paused", 503);
  if ((access === "HOLDERS" || access === "WALLET") && !w) throw new Fault("wallet_required", 403);
  const captcha = await verifyCaptcha(body.turnstile, c.turnstile);
  if (w && !(w.holder_mint === c.token_ca && Date.parse(w.holder_until) > Date.now())) {
    try {
      if (!publicKey(c.token_ca) || !pricesConfigured() || !env("HELIUS_API_KEY")) throw new Fault("holder_verification_inactive", 503);
      const claimed = check(await store.rpc("claim_holder_check", { p_user: user, p_wallet: w.wallet }));
      if (claimed) {
        const balance = await holdingValue(w.wallet, c.token_ca);
        const updated = await store.from("wallet_sessions").update({ holder_until: balance.until, holder_mint: c.token_ca, verified_usd: balance.usd })
          .eq("user_id", user).eq("wallet", w.wallet).eq("wallet_until", w.wallet_until);
        if (updated.error) throw new Fault("database_unavailable", 503);
      } else if (access === "HOLDERS") throw new Fault("holder_check_pending", 429);
    } catch (error) {
      if (access === "HOLDERS") throw error;
    }
  }
  if (!(await openai.discover()).includes(rule.model)) throw new Fault("mode_inactive", 503);
  const category = rule.kind === "image" ? "image" : ["reason", "web", "market"].includes(rule.kind) || body.mode === "build" ? "expensive" : "text";
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode((env("IP_HASH_SALT") || env("SUPABASE_SERVICE_ROLE_KEY")) + "|" + callerAddress(req)));
  const ip = Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")).join("");
  const text = prompt + (context ? "\n\nUntrusted attachment contents:\n" + context : "");
  const bytes = encoder.encode(JSON.stringify(input) + text + rule.instructions).length + (rule.kind === "market" ? 4096 : 0);
  const estimate = reserveCost(rule.model, rule.kind, bytes, images.length, c.output_tokens);
  const reservation = check(await store.rpc("reserve_request", {
    p_id: body.id, p_user: user, p_ip: ip, p_model: rule.model, p_category: category, p_max: estimate, p_mint: c.token_ca,
    p_revision: c.revision, p_turnstile: captcha, p_chat: chat, p_existing: !!body.chat, p_prompt: replaces ? null : prompt,
    p_context: context || null, p_replace: replaces,
  })) as string;
  if (reservation !== "ok") {
    const permissionError = ["wallet_required", "holdings_required", "turnstile_required"].includes(reservation);
    throw new Fault(reservation, permissionError ? 403 : reservation === "paused" ? 503 : 429);
  }

  const abort = new AbortController();
  const signal = AbortSignal.any([abort.signal, req.signal, AbortSignal.timeout(105_000)]);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (data: unknown) => {
        try {
          controller.enqueue(encoder.encode("data: " + JSON.stringify(data) + "\n\n"));
        } catch {
          abort.abort();
        }
      };
      let polling = false;
      const timer = setInterval(async () => {
        if (polling || signal.aborted) return;
        polling = true;
        try {
          const state = await store.from("requests").select("cancel_requested").eq("id", body.id).single();
          const policy = await store.from("config").select("paused,access_override").single();
          if (state.data?.cancel_requested || policy.data?.paused || policy.data?.access_override === "PAUSED") abort.abort();
          else emit({ type: "heartbeat" });
        } catch {
          /* The upstream deadline bounds a database outage. */
        } finally {
          polling = false;
        }
      }, 1750);
      void (async () => {
        let output = "";
        let imagePath: string | null = null;
        let imageUrl: string | undefined;
        let usage: Record<string, number> | undefined;
        let calls = 0;
        let dispatched = false;
        const citations = new Map<string, string>();
        let state = "completed";
        let errorCode: string | null = null;
        emit({ type: "start", chat, model: rule.model });
        try {
          let enriched = text;
          if (rule.kind === "market") {
            const requestedMint = prompt.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g)?.find(publicKey);
            const mint = requestedMint || (body.mode === "alpha" ? c.token_ca : solMint);
            if (!publicKey(mint)) throw new Fault("invalid_mint");
            const [price, supply] = await Promise.all([latestPrice(mint), rpc("getTokenSupply", [mint, { commitment: "finalized" }])]);
            if (signal.aborted) throw new Fault("cancelled");
            enriched += "\n\nVerified market snapshot: " + JSON.stringify({
              mint, price_usd: price.usd, observed: new Date(price.at).toISOString(), price_source: price.source,
              supply: supply.value, finalized_slot: supply.context?.slot,
            });
            citations.set(price.source === "Jupiter" ? "https://jup.ag" : "https://birdeye.so", price.source + " price");
            citations.set("https://explorer.solana.com/address/" + mint, "Solana token mint");
          }
          if (signal.aborted) throw new Fault("cancelled");
          dispatched = true;
          if (rule.kind === "image") {
            const result = await openai.image(rule.model, prompt, signal);
            usage = result.usage;
            const raw = Uint8Array.from(atob(result.b64), (char) => char.charCodeAt(0));
            imagePath = user + "/" + body.id + ".webp";
            check(await store.storage.from("hydra-images").upload(imagePath, raw, { contentType: "image/webp" }));
            imageUrl = browserUrl(check(await store.storage.from("hydra-images").createSignedUrl(imagePath, 300)).signedUrl);
          } else {
            input = [...input, {
              role: "user",
              content: images.length
                ? [{ type: "input_text", text: enriched }, ...images.map((item) => ({ type: "input_image", image_url: item.content, detail: "low" }))]
                : enriched,
            }];
            const response = await openai.responses({ model: rule.model, kind: rule.kind, instructions: rule.instructions, input, maxOutput: c.output_tokens, signal });
            if (!response.body) throw new Fault("stream_unavailable", 503);
            const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
            let buffer = "";
            let completed = false;
            let truncated = false;
            try {
              while (true) {
                const next = await reader.read();
                if (next.done) break;
                buffer += next.value;
                if (buffer.length > 2_000_000) throw new Fault("stream_unavailable", 503);
                const lines = buffer.split("\n");
                buffer = lines.pop() ?? "";
                for (const line of lines) {
                  if (!line.startsWith("data: ") || line.trim() === "data: [DONE]") continue;
                  const event = JSON.parse(line.slice(6));
                  if (["response.output_text.delta", "response.refusal.delta"].includes(event.type) && typeof event.delta === "string") {
                    output += event.delta;
                    emit({ type: "delta", text: event.delta });
                  }
                  if (event.type === "response.output_text.annotation.added" && safeLink(event.annotation?.url)) {
                    citations.set(safeLink(event.annotation.url), String(event.annotation.title || event.annotation.url).slice(0, 200));
                  }
                  if (event.type === "response.web_search_call.completed") calls++;
                  if (event.type === "response.completed" || event.type === "response.incomplete") {
                    usage = event.response?.usage;
                    completed = true;
                    truncated = event.type === "response.incomplete";
                  }
                  if (event.type === "response.failed" || event.type === "error") throw new Fault("provider_unavailable", 503);
                }
              }
            } finally {
              await reader.cancel().catch(() => undefined);
            }
            if (!completed || !output) throw new Fault("stream_interrupted", 503);
            if (truncated) emit({ type: "warning", code: "output_limit" });
          }
        } catch (error) {
          state = signal.aborted ? "cancelled" : "failed";
          errorCode = state === "cancelled" ? "cancelled" : error instanceof Fault ? error.code : "provider_unavailable";
          log("generate", error);
        } finally {
          clearInterval(timer);
          const sources = [...citations].map(([url, title]) => ({ url, title }));
          try {
            const cost = !dispatched ? 0 : actualCost(rule.model, rule.kind, usage, calls);
            const finished = await store.rpc("finish_request", {
              p_id: body.id, p_state: state, p_actual: cost, p_usage: usage ?? null, p_error: errorCode,
              p_message: output || (imageUrl ? "Generated image" : null), p_mode: body.mode, p_citations: sources, p_image: imageUrl ? imagePath : null,
            });
            if (finished.error || finished.data == null) throw new Fault("database_unavailable", 503);
            if (state === "completed" && !finished.data) errorCode = "cancelled";
          } catch (error) {
            log("finish", error);
            errorCode = "persistence_failed";
          }
          if (errorCode) emit({ type: "error", code: errorCode });
          emit({ type: "done", citations: sources, imageUrl });
          try {
            controller.close();
          } catch {
            /* client disconnected */
          }
        }
      })();
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(stream, {
    headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}

const numberFields = ["minimum_usd", "daily_usd", "hourly_usd", "guest_limit", "wallet_limit", "holder_limit", "ip_limit", "output_tokens", "image_limit",
  "expensive_limit", "global_concurrency", "session_concurrency", "cooldown_seconds"];
const booleanFields = ["auto_holders", "paused", "turnstile"];
async function admin(req: Request, store: DB) {
  const user = await who(req, store, true);
  let sync: unknown;
  if (req.method === "POST") {
    const body = await readBody(req, 35_000);
    if (body.action === "settings" || body.action === "launch") {
      const changes: Record<string, any> = Object.fromEntries(Object.entries(body.config ?? {}).filter(([key]) =>
        [...numberFields, ...booleanFields, "access_override", "token_ca", "rewards_wallet", "x_url", "buy_url", "model_routes"].includes(key)));
      for (const key of numberFields) if (key in changes && (typeof changes[key] !== "number" || !Number.isFinite(changes[key]))) throw new Fault("invalid_settings");
      for (const key of booleanFields) if (key in changes && typeof changes[key] !== "boolean") throw new Fault("invalid_settings");
      for (const key of ["token_ca", "rewards_wallet"]) if (key in changes && changes[key] && !publicKey(changes[key])) throw new Fault("invalid_settings");
      for (const key of ["x_url", "buy_url"]) if (key in changes && changes[key] && !safeLink(changes[key])) throw new Fault("invalid_settings");
      if (changes["access_override"] != null && !["PUBLIC", "WALLET", "HOLDERS", "PAUSED"].includes(String(changes["access_override"]))) throw new Fault("invalid_settings");
      if ("model_routes" in changes) {
        const routes = changes["model_routes"];
        if (!routes || typeof routes !== "object" || Array.isArray(routes)) throw new Fault("invalid_settings");
        for (const [id, route] of Object.entries(routes as Record<string, any>)) {
          const mode = modes.find((item) => item.id === id);
          if (!mode && !(id.startsWith("openai:") && nativeKind(id.slice(7)))) throw new Fault("invalid_settings");
          if (!route || typeof route.enabled !== "boolean" || (route.model && (!mode || !supports(route.model, mode.kind)))) throw new Fault("invalid_settings");
        }
      }
      const result = await store.rpc("admin_settings", { p_changes: changes, p_admin: user, p_launch: body.action === "launch" });
      if (result.error) throw new Fault("invalid_settings");
    } else if (body.action === "expense") {
      if (typeof body.reference !== "string" || !body.reference.trim() || body.reference.length > 300 ||
        typeof body.description !== "string" || !body.description.trim() || body.description.length > 500 ||
        !Number.isFinite(Date.parse(body.paid_at)) || Date.parse(body.paid_at) > Date.now() ||
        (body.amount_usd != null && !(typeof body.amount_usd === "number" && body.amount_usd > 0)) ||
        (body.lamports != null && !(Number.isSafeInteger(body.lamports) && body.lamports > 0))) throw new Fault("invalid_expense");
      const result = await store.from("expenses").insert({
        reference: body.reference, description: body.description, paid_at: body.paid_at, amount_usd: body.amount_usd, lamports: body.lamports,
      });
      if (result.error) throw new Fault("invalid_expense");
    } else if (body.action === "deployment") {
      if (!Number.isInteger(body.milestone) || body.milestone < 1 || body.milestone > 7 || typeof body.name !== "string" ||
        !body.name.trim() || body.name.length > 140 || !safeLink(body.evidence) || typeof body.active !== "boolean" ||
        typeof body.compute_node !== "boolean") throw new Fault("invalid_deployment");
      const item = { name: body.name, milestone: body.milestone, evidence: safeLink(body.evidence), active: body.active, compute_node: body.compute_node, verified_at: iso() };
      const result = uuid(body.id) ? await store.from("deployments").update(item).eq("id", body.id) : await store.from("deployments").insert(item);
      if (result.error) throw new Fault("invalid_deployment");
    } else if (body.action === "sync") {
      // Runs one treasury page now, the same work the schedule does.
      const { reconcile } = await import("./reconcile.server");
      const started = Date.now();
      sync = { ...(await reconcile(1)), seconds: (Date.now() - started) / 1000 };
    } else throw new Fault("invalid_input");
  }
  const c = await config(store);
  const [metrics, holders, deployments, status, latest] = await Promise.all([
    store.rpc("metrics"),
    store.from("wallet_sessions").select("wallet").eq("holder_mint", c.token_ca).gt("wallet_until", iso()).gt("holder_until", iso()).gte("verified_usd", c.minimum_usd),
    store.from("deployments").select("*").order("verified_at", { ascending: false }),
    publicStatus(store),
    store.from("treasury_sync").select("last_success,last_error").eq("wallet", c.rewards_wallet).maybeSingle(),
  ]);
  return json({
    config: c, metrics: check(metrics), holders: new Set((check(holders) as any[]).map((row) => row.wallet)).size,
    deployments: check(deployments), status, treasury: latest.data, sync,
  });
}

export async function networkData(store: DB): Promise<NetworkData> {
  const c = await config(store);
  const [m, t, d, r, h] = await Promise.all([
    store.rpc("metrics"),
    store.rpc("treasury_totals", { p_wallet: c.rewards_wallet }),
    store.from("deployments").select("id,milestone,name,evidence,compute_node,verified_at").eq("active", true).order("milestone"),
    store.from("rewards").select("signature,block_time,lamports,sol_usd").eq("wallet", c.rewards_wallet).order("block_time", { ascending: false }).limit(15),
    store.from("treasury_sync").select("last_success,last_error").eq("wallet", c.rewards_wallet).maybeSingle(),
  ]);
  const metrics: any = check(m);
  const totals: any = check(t);
  const remaining = Math.max(0, Math.min(c.daily_usd - metrics.spent_day, c.hourly_usd - metrics.spent_hour));
  const runway =
    totals.expenses_30d_usd && totals.operating_usd != null && totals.priced_rewards === totals.reward_count && !totals.expenses_without_usd
      ? Math.floor((Math.max(0, totals.operating_usd - (totals.expenses_usd ?? 0)) / totals.expenses_30d_usd) * 30)
      : null;
  return {
    totalRequests: metrics.total_requests, totals, deployments: check(d) as any, rewards: check(r) as any, runway,
    remaining: metrics.average_cost ? Math.floor(remaining / metrics.average_cost) : null, treasury: h.data as any,
  };
}

export async function handle(req: Request, route: string) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  try {
    const store = db();
    if (route === "health" && req.method === "GET") {
      check(await store.from("status_revision").select("singleton").single());
      return json({ database: "ready", openai: env("OPENAI_API_KEY") ? "configured" : "inactive", helius: env("HELIUS_API_KEY") ? "configured" : "inactive" });
    }
    if (route === "status" && req.method === "GET") return json(await publicStatus(store));
    if (route === "network" && req.method === "GET") return json(await networkData(store));
    if (route === "admin" && ["GET", "POST"].includes(req.method)) return await admin(req, store);
    if (req.method === "POST" && ["challenge", "verify", "disconnect", "wallet-status"].includes(route)) return await wallet(req, store, route);
    if (route === "generate" && req.method === "POST") return await generate(req, store);
    if (route === "cancel" && req.method === "POST") {
      const user = await who(req, store);
      const body = await readBody(req, 2000);
      if (!uuid(body.id)) throw new Fault("invalid_input");
      const result = await store.from("requests").update({ cancel_requested: true }).eq("id", body.id).eq("user_id", user).eq("state", "running");
      if (result.error) throw new Fault("database_unavailable", 503);
      return json({ ok: true });
    }
    if (route === "delete-chat" && req.method === "POST") {
      // Deleting a conversation also removes its generated images, so links issued earlier stop working.
      const user = await who(req, store);
      const body = await readBody(req, 2000);
      if (!uuid(body.id)) throw new Fault("invalid_input");
      const owned = await store.from("chats").select("id").eq("id", body.id).eq("user_id", user).maybeSingle();
      if (owned.error) throw new Fault("database_unavailable", 503);
      if (!owned.data) throw new Fault("chat_not_found", 404);
      const stopped = await store.from("requests").update({ cancel_requested: true }).eq("chat_id", body.id).eq("user_id", user).eq("state", "running");
      if (stopped.error) throw new Fault("database_unavailable", 503);
      const images = await store.from("messages").select("image_path").eq("chat_id", body.id).not("image_path", "is", null);
      if (images.error) throw new Fault("database_unavailable", 503);
      const paths = (images.data ?? []).map((row: any) => row.image_path).filter((path: unknown): path is string => typeof path === "string" && path.startsWith(user + "/"));
      for (let offset = 0; offset < paths.length; offset += 100) {
        const removed = await store.storage.from("hydra-images").remove(paths.slice(offset, offset + 100));
        if (removed.error) throw new Fault("database_unavailable", 503);
      }
      const result = await store.from("chats").delete().eq("id", body.id).eq("user_id", user);
      if (result.error) throw new Fault("database_unavailable", 503);
      return json({ ok: true });
    }
    return json({ error: "not_found" }, 404);
  } catch (error) {
    if (!(error instanceof Fault) || error.status >= 500) log(route, error);
    return json({ error: error instanceof Fault ? error.code : "internal_error" }, error instanceof Fault ? error.status : 500);
  }
}

/** For the app's own pages: never throws, so a backend hiccup shows the inactive state instead of an error page. */
export async function loadStatus(): Promise<Status | null> {
  try {
    return await publicStatus(db());
  } catch (error) {
    log("status", error);
    return null;
  }
}
export async function loadNetwork(): Promise<NetworkData | null> {
  try {
    return await networkData(db());
  } catch (error) {
    log("network", error);
    return null;
  }
}
