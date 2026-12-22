/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Circle, Database, ExternalLink, Globe2, Network, Radio, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { api, describe, friendly } from "@/lib/hydra/api";
import { modes } from "@/lib/hydra/catalog";
import { networkQuery } from "@/lib/hydra/queries";
import type { Deployment } from "@/lib/hydra/types";
import { Mark } from "./ui";

const milestones = [
  "Initial Inference Infrastructure", "Independent API Providers", "Self-Hosted Open Models", "Dedicated GPU Infrastructure",
  "Multi-Region Deployment", "Independent Node Operators", "Distributed Intelligence Network",
];
const fmt = (n?: number | null) => (n == null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(n));
const usd = (n?: number | null) =>
  n == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
const sol = (n?: number | null) => (n == null ? "—" : fmt(n / 1e9) + " SOL");

export function NetworkPage() {
  const queryClient = useQueryClient();
  const hydrated = useHydrated();
  // Polling is the fallback; a live signal refreshes the figures as soon as a reward, expense or deployment is recorded.
  const result = useQuery({ ...networkQuery, refetchInterval: 60_000 });
  const data = result.data ?? undefined;
  const error = result.data === null || result.isError ? (friendly["backend_unavailable"] ?? "") : "";
  const [chosen, setChosen] = useState<string>();
  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: networkQuery.queryKey });
    const channel = supabase
      .channel("hydra-network-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "network_revision" }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
  const selected = data?.deployments.find((node) => node.id === chosen);
  const totals = data?.totals;
  const sync = data?.treasury;
  const health =
    sync?.last_success && (!sync.last_error || sync.last_success > sync.last_error)
      ? "Treasury sync active"
      : sync?.last_error
        ? "Treasury sync interrupted"
        : "Treasury sync pending";
  const metrics: [string, string, string][] = [
    ["Total AI requests", fmt(data?.totalRequests), "Generation requests received"],
    ["Total creator rewards", sol(totals?.["reward_lamports"]), usd(totals?.["reward_usd"]) + " priced rewards"],
    ["Operating treasury", sol(totals?.["operating_lamports"]), "80% accounting allocation"],
    ["Sovereignty reserve", sol(totals?.["reserve_lamports"]), "20% accounting allocation"],
    ["Confirmed expenses", usd(totals?.["expenses_usd"]), sol(totals?.["expenses_lamports"]) + " recorded in SOL"],
    ["Active compute nodes", fmt(data?.deployments.filter((node) => node.compute_node).length), "Verified physical compute"],
    ["Estimated remaining requests", fmt(data?.remaining), "Current API budget and observed cost"],
    ["Estimated runway", data?.runway == null ? "—" : data.runway + " days", "Based on confirmed 30-day expenses"],
  ];
  const deployed = new Set(data?.deployments.map((node) => node.milestone) ?? []);
  return (
    <div className="page-content">
      <p className="eyebrow"><Network size={15} /> INFRASTRUCTURE</p>
      <h1>HYDRA Network</h1>
      <p className="page-lead">Follow verified funding, live infrastructure and the path to distributed intelligence.</p>
      {error && <div className="notice">{error}</div>}
      <div className="metrics-grid">
        {metrics.map(([label, value, detail]) => (
          <article key={label}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>
        ))}
      </div>
      <section className="page-panel">
        <div className="panel-title">
          <h2>Network topology</h2>
          <span className="status-pill"><i />{data?.deployments.length ? "Verified deployments" : "Awaiting deployments"}</span>
        </div>
        <div className="network-graph">
          <div className="graph-root"><Mark size={53} /><strong>HYDRA</strong></div>
          {!!data?.deployments.length && (
            <div className="graph-nodes">
              {data.deployments.map((node) => (
                <button className="small-button" key={node.id} aria-pressed={chosen === node.id} onClick={() => setChosen(node.id)}>
                  {node.compute_node ? <Server size={16} /> : <Database size={16} />} {node.name}
                </button>
              ))}
            </div>
          )}
          {selected ? (
            <a className="source-link" href={selected.evidence} target="_blank" rel="noreferrer">View deployment evidence <ArrowUpRight size={14} /></a>
          ) : (
            <p>{data?.deployments.length ? "Select a deployment to see its evidence." : "Verified providers and physical compute nodes appear here when deployed."}</p>
          )}
        </div>
      </section>
      <section className="page-panel">
        <div className="panel-title"><h2>Infrastructure roadmap</h2><span>{deployed.size} of 7 verified</span></div>
        <ol className="roadmap">
          {milestones.map((label, i) => (
            <li key={label}>
              <span>{String(i + 1).padStart(2, "0")}</span>{label}
              <small>{deployed.has(i + 1) ? <ShieldCheck size={15} /> : <Circle size={11} />} {deployed.has(i + 1) ? "Verified" : "Planned"}</small>
            </li>
          ))}
        </ol>
      </section>
      <section className="page-panel">
        <div className="panel-title"><h2>Verified transactions</h2><span>{health}</span></div>
        {data?.rewards.length ? (
          <div className="transaction-list">
            {data.rewards.map((row) => (
              <a key={row.signature} href={"https://explorer.solana.com/tx/" + row.signature} target="_blank" rel="noreferrer">
                <span>{row.signature.slice(0, 9)}…{row.signature.slice(-7)} <ExternalLink size={12} /></span>
                <time>{new Date(row.block_time).toLocaleDateString("en-US", hydrated ? {} : { timeZone: "UTC" })}</time>
                <strong>{sol(row.lamports)}</strong>
              </a>
            ))}
          </div>
        ) : (
          <p className="muted">Verified creator reward claims will appear after reconciliation.</p>
        )}
      </section>
    </div>
  );
}

export function Manifesto() {
  return (
    <article className="page-content manifesto">
      <p className="eyebrow"><Globe2 size={15} /> MANIFESTO</p>
      <h1>Intelligence without<br />a kill switch.</h1>
      <p className="page-lead">HYDRA is a community-funded AI workspace built on Solana. Our goal is to keep useful intelligence accessible when any one provider goes offline.</p>
      <section>
        <h2>Open access, shared responsibility</h2>
        <p>Anyone can explore the workspace. The first 24 hours after launch are open to the public. Access can then require a verified Solana wallet or a minimum value of HYDRA holdings. Wallet verification uses a signature and requires no transfer, staking or lockup.</p>
      </section>
      <section>
        <h2>Fund what comes next</h2>
        <p>Of independently verified Creator Rewards, 80% is allocated to AI usage and operating infrastructure. The remaining 20% accrues to a Sovereignty Reserve for independent GPU servers, self-hosted models and expansion. Allocations, wallet transfers and confirmed expenses are tracked separately.</p>
      </section>
      <section>
        <h2>Build for independence</h2>
        <p>HYDRA begins with externally hosted inference. As the network grows, the Sovereignty Reserve is intended to fund dedicated GPUs, self-hosted models and independent node operators. The long-term objective is an intelligence network capable of operating without dependence on any single provider.</p>
      </section>
    </article>
  );
}

const numericLabels: Record<string, string> = {
  minimum_usd: "Minimum holdings (USD)", daily_usd: "Rolling daily budget (USD)", hourly_usd: "Rolling hourly budget (USD)",
  guest_limit: "Guest requests/hour", wallet_limit: "Wallet requests/hour", holder_limit: "Holder requests/hour", ip_limit: "Requests per IP/hour",
  output_tokens: "Maximum output tokens", image_limit: "Images/hour", expensive_limit: "Expensive requests/hour",
  global_concurrency: "Global concurrent requests", session_concurrency: "Concurrent requests per session", cooldown_seconds: "Cooldown (seconds)",
};
const textLabels: Record<string, string> = { token_ca: "Token contract address", rewards_wallet: "Rewards wallet address", x_url: "X URL", buy_url: "BUY URL" };
const syncLabels: Record<string, string> = {
  inactive: "Treasury sync is waiting for the rewards wallet, the Solana connection and the claim rule.",
  in_progress: "Another sync is already running.",
  caught_up: "Treasury is up to date.",
  more_history: "Sync ran; older history is still being read.",
};
type AdminData = {
  config: any; metrics: any; holders: number; deployments: Deployment[];
  status: { models: string[]; access: string; provider: string };
  treasury: { last_success: string | null; last_error: string | null } | null;
  sync?: { state: string; verified: number; priced: number; seconds: number };
};
export function Admin() {
  const [data, setData] = useState<AdminData>();
  const [form, setForm] = useState<any>({});
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => 0);
  async function load(body?: unknown, reloadForm = true) {
    const result = await api<AdminData>("admin", body, "admin");
    setData(result);
    if (reloadForm) setForm(result.config);
    return result;
  }
  useEffect(() => {
    void load()
      .catch((err) => {
        if (!["session_required", "admin_required"].includes(err.message)) setError(describe(err));
      })
      .finally(() => setLoading(false));
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const signedIn = !!data;
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(() => void load(undefined, false).catch(() => undefined), 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);
  const set = (key: string, value: unknown) => setForm((prev: any) => ({ ...prev, [key]: value }));
  async function action(body: unknown) {
    setError("");
    setNote("");
    setBusy(true);
    try {
      const result = await load(body);
      setNote(result.sync ? `${syncLabels[result.sync.state] ?? "Sync finished."} ${result.sync.verified} new claims, ${result.sync.priced} prices completed, ${result.sync.seconds.toFixed(1)} s.` : "Changes saved.");
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }
  const configUpdate = () => {
    const populated: Record<string, unknown> = Object.fromEntries(
      [...Object.keys(numericLabels), ...Object.keys(textLabels), "access_override", "paused", "turnstile", "auto_holders", "model_routes"].map((key) => [key, form[key]]),
    );
    for (const key of Object.keys(textLabels)) if (!populated[key]) populated[key] = null;
    return populated;
  };
  return (
    <div className="page-content">
      <p className="eyebrow"><ShieldCheck size={15} /> PRIVATE ADMINISTRATION</p>
      <h1>Workspace controls</h1>
      {error && <div className="notice" role="alert">{error}</div>}
      {note && <div className="notice success" role="status">{note}</div>}
      {loading ? (
        <p className="muted">Checking authorization…</p>
      ) : !data ? (
        <form
          className="page-panel login-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            setBusy(true);
            const fields = new FormData(e.currentTarget);
            try {
              const result = await supabase.auth.signInWithPassword({ email: String(fields.get("email")), password: String(fields.get("password")) });
              if (result.error) throw new Error("admin_required");
              await load();
            } catch (err) {
              setError(describe(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>Administrator sign-in</h2>
          <label>Email<input name="email" type="email" required autoComplete="username" /></label>
          <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
          <button className="primary" disabled={busy}>Sign in</button>
        </form>
      ) : (
        <>
          <div className="metrics-grid">
            {Object.entries({
              "Effective access": data.status.access,
              "Inference health": data.status.provider,
              "Treasury last sync": data.treasury?.last_success ? new Date(data.treasury.last_success).toLocaleString() : "Pending",
              "Active sessions": fmt(data.metrics.active_sessions),
              "Total requests": fmt(data.metrics.total_requests),
              "Failed requests": fmt(data.metrics.failed_requests),
              "Verified holders": fmt(data.holders),
              "In flight": fmt(data.metrics.running),
              "Actual usage (24h)": usd(data.metrics.actual_day),
              "Actual usage (all time)": usd(data.metrics.actual_total),
              "Daily budget remaining": usd(Math.max(0, data.config.daily_usd - data.metrics.spent_day)),
              "Hourly budget remaining": usd(Math.max(0, data.config.hourly_usd - data.metrics.spent_hour)),
            }).map(([label, value]) => (
              <article key={label}><span>{label}</span><strong>{value}</strong></article>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void action({ action: "settings", config: configUpdate() }); }}>
            <section className="page-panel">
              <div className="panel-title"><h2>Access & launch</h2><span><Radio size={13} /> {data.status.access}</span></div>
              <label>
                Access policy
                <select value={form.access_override ?? ""} onChange={(e) => set("access_override", e.target.value || null)}>
                  <option value="">Automatic launch policy</option><option>PUBLIC</option><option>WALLET</option><option>HOLDERS</option><option>PAUSED</option>
                </select>
              </label>
              {Object.entries({ auto_holders: "Switch to holder access after 24 hours", paused: "Emergency generation pause", turnstile: "Require Cloudflare Turnstile" }).map(([key, label]) => (
                <label className="checkbox" key={key}><input type="checkbox" checked={!!form[key]} onChange={(e) => set(key, e.target.checked)} />{label}</label>
              ))}
              {data.config.launch_at ? (
                <p className="muted">
                  Launch recorded {new Date(data.config.launch_at).toLocaleString()}. {Math.max(0, Math.ceil((Date.parse(data.config.launch_at) + 86400000 - now) / 60000))} minutes until the 24-hour boundary.
                </p>
              ) : (
                <button type="button" className="small-button" disabled={busy} onClick={() => void action({ action: "launch", config: configUpdate() })}>Activate 24-hour launch</button>
              )}
            </section>
            <section className="page-panel">
              <h2>Budgets & limits</h2>
              <div className="form-grid">
                {Object.entries(numericLabels).map(([key, label]) => (
                  <label key={key}>{label}<input required type="number" min="0" step={key.endsWith("_usd") ? "0.01" : "1"} value={form[key] ?? ""} onChange={(e) => set(key, e.target.valueAsNumber)} /></label>
                ))}
              </div>
            </section>
            <section className="page-panel">
              <h2>Model routing</h2>
              <div className="form-grid">
                {modes.map((mode) => {
                  const route = form.model_routes?.[mode.id] ?? {};
                  const update = (value: object) => set("model_routes", { ...form.model_routes, [mode.id]: { enabled: true, ...route, ...value } });
                  return (
                    <div key={mode.id}>
                      <label className="checkbox"><input type="checkbox" checked={route.enabled !== false} onChange={(e) => update({ enabled: e.target.checked })} /> HYDRA {mode.label}</label>
                      <input aria-label={"HYDRA " + mode.label + " model"} list="openai-models" value={route.model ?? mode.model} onChange={(e) => update({ model: e.target.value || mode.model })} />
                    </div>
                  );
                })}
                {data.status.models.map((model) => (
                  <label key={model} className="checkbox">
                    <input type="checkbox" checked={form.model_routes?.["openai:" + model]?.enabled !== false}
                      onChange={(e) => set("model_routes", { ...form.model_routes, ["openai:" + model]: { enabled: e.target.checked } })} />
                    {model}
                  </label>
                ))}
                <datalist id="openai-models">{data.status.models.map((model) => <option key={model} value={model} />)}</datalist>
              </div>
            </section>
            <section className="page-panel">
              <h2>Public configuration</h2>
              <div className="form-grid">
                {Object.entries(textLabels).map(([key, label]) => (
                  <label key={key}>{label}<input value={form[key] ?? ""} onChange={(e) => set(key, e.target.value)} /></label>
                ))}
              </div>
            </section>
            <button className="primary" disabled={busy}>Save settings</button>
          </form>
          <section className="page-panel">
            <div className="panel-title">
              <h2>Treasury sync</h2>
              <span>{data.treasury?.last_error && (!data.treasury.last_success || data.treasury.last_error > data.treasury.last_success) ? "Last attempt failed" : data.treasury?.last_success ? "Healthy" : "Pending"}</span>
            </div>
            <p className="muted">Runs automatically every 5 minutes on the published site. Run it once now to check the rewards wallet immediately.</p>
            <button type="button" className="small-button" disabled={busy} onClick={() => void action({ action: "sync" })}><RefreshCw size={14} />Sync treasury now</button>
          </section>
          <form
            className="page-panel"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void action({
                action: "expense", reference: f.get("reference"), description: f.get("description"),
                paid_at: new Date(String(f.get("paid_at"))).toISOString(),
                amount_usd: f.get("amount_usd") ? Number(f.get("amount_usd")) : null, lamports: f.get("lamports") ? Number(f.get("lamports")) : null,
              });
            }}
          >
            <h2>Record confirmed expense</h2>
            <div className="form-grid">
              <label>Description<input name="description" required /></label>
              <label>Receipt or transaction reference<input name="reference" required /></label>
              <label>Paid on<input name="paid_at" type="date" required /></label>
              <label>USD amount<input name="amount_usd" type="number" min="0.01" step="0.01" /></label>
              <label>Lamports<input name="lamports" type="number" min="1" /></label>
            </div>
            <button className="small-button" disabled={busy}>Record expense</button>
          </form>
          <form
            className="page-panel"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void action({ action: "deployment", milestone: Number(f.get("milestone")), name: f.get("name"), evidence: f.get("evidence"), active: true, compute_node: !!f.get("compute_node") });
            }}
          >
            <h2>Verify deployment</h2>
            <div className="form-grid">
              <label>Milestone<select name="milestone">{milestones.map((label, i) => <option value={i + 1} key={label}>{label}</option>)}</select></label>
              <label>Deployment name<input name="name" required /></label>
              <label>Evidence URL<input name="evidence" type="url" required /></label>
              <label className="checkbox"><input type="checkbox" name="compute_node" />Physical compute node</label>
            </div>
            <button className="small-button" disabled={busy}>Record deployment</button>
            {data.deployments.map((node) => (
              <div className="admin-deployment" key={node.id}>
                <span>{node.name}</span>
                <button type="button" className="small-button" disabled={busy} onClick={() => void action({ ...node, action: "deployment", active: !node.active })}>{node.active ? "Deactivate" : "Activate"}</button>
              </div>
            ))}
          </form>
          <button className="small-button" onClick={async () => { await supabase.auth.signOut(); setData(undefined); setForm({}); setNote(""); }}>Sign out</button>
        </>
      )}
    </div>
  );
}
