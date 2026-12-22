import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import bs58 from "bs58";
import {
  ArrowRight, ArrowUpRight, ChevronDown, History, Menu, Network, PanelLeftClose, PanelLeftOpen, Plus, ScrollText, Search, Settings,
  Trash2, Wallet, X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  api, deleteChat, describe, friendly, listChats, openChat, request, type Attachment, type Chat, type Message,
} from "@/lib/hydra/api";
import { statusQuery } from "@/lib/hydra/queries";
import { emptyStatus, type Status } from "@/lib/hydra/types";
import { Dialog, Mark, ModelPicker, modeName } from "./ui";

type WalletProvider = {
  connect: () => Promise<{ publicKey: { toString: () => string } } | undefined>;
  publicKey?: { toString: () => string };
  signMessage: (data: Uint8Array, encoding?: string) => Promise<{ signature: Uint8Array } | Uint8Array>;
};
export type Turnstile = {
  render: (node: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};
export const extensions = () =>
  window as typeof window & { phantom?: { solana?: WalletProvider }; solflare?: WalletProvider; turnstile?: Turnstile };
type AppPath = "/" | "/network" | "/manifesto" | "/admin";
type Run = { id: string; abort: AbortController; chat?: string | undefined };

function useWorkspaceState() {
  const route = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const statusResult = useQuery({ ...statusQuery, refetchInterval: 15_000 });
  const status: Status = statusResult.data ?? emptyStatus;
  const refetchStatus = statusResult.refetch;
  const [sidebar, setSidebar] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [mode, setMode] = useState("core");
  const [picker, setPicker] = useState(false);
  const [dialog, setDialog] = useState<"search" | "settings" | "wallet" | null>(null);
  const [query, setQuery] = useState("");
  const [chats, setChats] = useState<Chat[]>([]);
  const [chat, setChat] = useState<string>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [alert, setAlert] = useState("");
  const [active, setActive] = useState(false);
  const [wallet, setWallet] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState("");
  const [captcha, setCaptcha] = useState("");
  const composer = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const modelArea = useRef<HTMLDivElement>(null);
  const widget = useRef<string | undefined>(undefined);
  const ongoing = useRef<Run | null>(null);
  const selection = useRef(0);

  const loadStatus = () => void refetchStatus();
  async function refreshChats() {
    try {
      setChats(await listChats());
    } catch {
      /* conversation stays open */
    }
  }
  useEffect(() => {
    void refreshChats();
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session)
        void api<{ wallet: string | null }>("wallet-status", {}, "guest").then((result) => setWallet(result.wallet)).catch(() => undefined);
    });
    // Settings changes arrive as live events; the 15-second refresh above is the fallback.
    const subscription = supabase
      .channel("hydra-settings-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "status_revision" }, () => void refetchStatus())
      .subscribe();
    return () => {
      void supabase.removeChannel(subscription);
    };
  }, [refetchStatus]);
  useEffect(() => {
    if (!status.autoHolders || !status.launchAt) return;
    const remaining = Date.parse(status.launchAt) + 86_400_000 - Date.now();
    if (remaining < 0 || remaining > 86_400_000) return;
    const timer = setTimeout(() => void refetchStatus(), remaining + 100);
    return () => clearTimeout(timer);
  }, [status.launchAt, status.autoHolders, refetchStatus]);
  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuery("");
        setDialog("search");
      }
      if (event.key === "Escape") {
        setPicker(false);
        setMobileNav(false);
      }
    };
    const close = (event: PointerEvent) => {
      if (!modelArea.current?.contains(event.target as Node)) setPicker(false);
    };
    addEventListener("keydown", shortcuts);
    addEventListener("pointerdown", close);
    return () => {
      removeEventListener("keydown", shortcuts);
      removeEventListener("pointerdown", close);
    };
  }, []);

  function go(url: AppPath) {
    if (route !== url) void navigate({ to: url });
    setMobileNav(false);
    setPicker(false);
  }
  function stop() {
    const run = ongoing.current;
    if (!run) return;
    run.abort.abort();
    void api("cancel", { id: run.id }, "guest").catch(() => undefined);
  }
  function reset() {
    stop();
    ongoing.current = null;
    selection.current++;
    setActive(false);
    setChat(undefined);
    setMessages([]);
    setFiles([]);
    setPrompt("");
    setAlert("");
    go("/");
    setTimeout(() => composer.current?.focus(), 20);
  }
  async function selectChat(id: string) {
    const selected = ++selection.current;
    stop();
    ongoing.current = null;
    setActive(false);
    setDialog(null);
    setAlert("");
    setFiles([]);
    setPrompt("");
    go("/");
    try {
      const history = await openChat(id);
      if (selection.current !== selected) return;
      setChat(id);
      setMessages(history);
    } catch (error) {
      if (selection.current === selected) setAlert(describe(error));
    }
  }
  function focusPrompt(value: string, model: string) {
    setMode(model);
    setPrompt(value);
    setAlert("");
    composer.current?.focus();
  }
  async function connect(name: "Phantom" | "Solflare") {
    setWalletError("");
    setWalletBusy(true);
    try {
      const provider = name === "Phantom" ? extensions().phantom?.solana : extensions().solflare;
      if (!provider) {
        setWalletError("The " + name + " extension was not detected. Open HYDRA in a supported wallet browser or install the extension.");
        return;
      }
      const response = await provider.connect();
      const address = (response?.publicKey ?? provider.publicKey)?.toString();
      if (!address) throw new Error("invalid_signature");
      const challenge = await api<{ id: string; message: string }>("challenge", { wallet: address }, "guest");
      const signed = await provider.signMessage(new TextEncoder().encode(challenge.message), "utf8");
      const signature = bs58.encode(signed instanceof Uint8Array ? signed : signed.signature);
      const verified = await api<{ wallet: string }>("verify", { wallet: address, id: challenge.id, signature }, "guest");
      setWallet(verified.wallet);
      setDialog(null);
    } catch (error) {
      setWalletError(describe(error));
    } finally {
      setWalletBusy(false);
    }
  }
  async function disconnect() {
    try {
      await api("disconnect", {}, "guest");
      setWallet(null);
    } catch (err) {
      setWalletError(describe(err));
    }
  }
  async function addFiles(selected: FileList | null) {
    if (!selected?.length) return;
    if (selected.length + files.length > 4) {
      setAlert("Attach up to four files per message.");
      return;
    }
    setPreparing(true);
    setAlert("");
    try {
      const { prepare } = await import("@/lib/hydra/files");
      const next = await Promise.all(Array.from(selected).map(prepare));
      if (next.some((item) => item.kind === "image")) setMode("vision");
      else if (!files.some((item) => item.kind === "image")) setMode("documents");
      setFiles((previous) => [...previous, ...next]);
    } catch (error) {
      setAlert(describe(error));
    } finally {
      setPreparing(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function submit(regenerate = false) {
    if (ongoing.current || preparing || (!regenerate && !prompt.trim() && !files.length)) return;
    setAlert("");
    if (status.access === "PAUSED") {
      setAlert(friendly["paused"] ?? "");
      return;
    }
    if ((status.access === "WALLET" || status.access === "HOLDERS") && !wallet) {
      setWalletError("");
      setDialog("wallet");
      return;
    }
    if (status.turnstile && !captcha) {
      setAlert(friendly["turnstile_required"] ?? "");
      return;
    }
    const last = messages.at(-1);
    const selectedMode = regenerate ? (last?.mode ?? mode) : mode;
    const id = crypto.randomUUID();
    const run: Run = { id, abort: new AbortController(), chat };
    ongoing.current = run;
    setActive(true);
    const placeholder: Message = { id, role: "assistant", content: "", mode: selectedMode };
    let started = false;
    let completed = false;
    try {
      const response = await request(
        "generate",
        { id, chat, mode: selectedMode, regenerate, prompt: regenerate ? "" : prompt, attachments: regenerate ? [] : files, turnstile: captcha },
        "guest",
        run.abort.signal,
      );
      if (!response.body) throw new Error("stream_interrupted");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      try {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          if (ongoing.current !== run) return;
          buffer += next.value;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const event = JSON.parse(line.slice(6));
            if (event.type === "start") {
              started = true;
              run.chat = event.chat;
              setChat(event.chat);
              setMessages((previous) => [
                ...previous,
                ...(regenerate ? [] : [{ id: id + "-user", role: "user" as const, content: prompt.trim() || "Analyze the attached files." }]),
                { ...placeholder, model: event.model },
              ]);
              if (!regenerate) {
                setPrompt("");
                setFiles([]);
              }
            } else if (event.type === "delta") {
              setMessages((previous) => previous.map((item) => (item.id === id ? { ...item, content: item.content + event.text } : item)));
            } else if (event.type === "error" || event.type === "warning") {
              setAlert(describe(event.code));
            } else if (event.type === "done") {
              completed = true;
              setMessages((previous) => previous.map((item) => (item.id === id ? { ...item, citations: event.citations, imageUrl: event.imageUrl } : item)));
            }
          }
        }
        if (!completed) throw new Error("stream_interrupted");
      } finally {
        await reader.cancel().catch(() => undefined);
      }
    } catch (error) {
      if (ongoing.current === run) setAlert(run.abort.signal.aborted ? (friendly["cancelled"] ?? "") : describe(error));
    } finally {
      if (ongoing.current === run) {
        if (completed && run.chat) {
          try {
            const saved = await openChat(run.chat);
            if (ongoing.current === run && saved.length) setMessages(saved);
          } catch {
            /* keep streamed content */
          }
        } else if (started) {
          setMessages((previous) => previous.filter((item) => item.id !== id || item.content));
        }
        if (ongoing.current === run) {
          ongoing.current = null;
          setActive(false);
          void refreshChats();
          setCaptcha("");
          if (widget.current) extensions().turnstile?.reset(widget.current);
        }
      }
    }
  }
  async function removeCurrentChat() {
    if (!chat || !window.confirm("Delete this conversation?")) return;
    try {
      await deleteChat(chat);
    } catch {
      setAlert(friendly["history_unavailable"] ?? "");
      return;
    }
    reset();
    void refreshChats();
    setDialog(null);
  }

  return {
    route, status, loadStatus, sidebar, setSidebar, mobileNav, setMobileNav, mode, setMode, picker, setPicker, dialog, setDialog,
    query, setQuery, chats, chat, messages, prompt, setPrompt, files, setFiles, preparing, alert, setAlert, active, wallet,
    walletBusy, walletError, setWalletError, captcha, setCaptcha, composer, fileInput, modelArea, widget,
    go, stop, reset, selectChat, focusPrompt, connect, disconnect, addFiles, submit, removeCurrentChat,
  };
}
export type Workspace = ReturnType<typeof useWorkspaceState>;
const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return value;
}
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const value = useWorkspaceState();
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

const accessLabels = { PUBLIC: "Public access", WALLET: "Wallet access", HOLDERS: "Holder access", PAUSED: "Generation paused" };

/** The sidebar, the top bar and the dialogs around every page. */
export function Shell({ children }: { children: ReactNode }) {
  const w = useWorkspace();
  const { status, route, wallet, chats, chat, mode, picker, dialog, query } = w;
  const isChat = !["/network", "/manifesto", "/admin"].includes(route);
  const showWallet = status.access === "HOLDERS" || status.access === "WALLET" || wallet;
  const recent = chats.filter((item) => item.title.toLowerCase().includes(query.toLowerCase()));
  const closeNav = () => {
    w.setMobileNav(false);
    w.setPicker(false);
  };
  return (
    <div className={"shell " + (w.sidebar ? "" : "sidebar-collapsed")}>
      {w.mobileNav && <button className="nav-overlay" aria-label="Close navigation" onClick={() => w.setMobileNav(false)} />}
      <aside className={"sidebar " + (w.mobileNav ? "mobile-open" : "")}>
        <div className="brand-row">
          <button className="brand" onClick={w.reset}><Mark /><span>HYDRA</span></button>
          <button className="icon-button collapse-control" aria-label="Collapse sidebar" onClick={() => w.setSidebar(false)}><PanelLeftClose size={17} /></button>
          <button className="icon-button mobile-only" aria-label="Close navigation" onClick={() => w.setMobileNav(false)}><X size={19} /></button>
        </div>
        <div className="sidebar-body">
          <button className="new-chat" onClick={w.reset}><Plus size={17} /><span>New chat</span></button>
          <button className="side-button search-button" onClick={() => { w.setQuery(""); w.setDialog("search"); w.setMobileNav(false); }}>
            <Search size={17} /><span>Search conversations</span><kbd>⌘ K</kbd>
          </button>
          <div className="history-area">
            <p className="menu-label">CONVERSATIONS</p>
            {chats.length ? (
              chats.map((item) => (
                <button onClick={() => void w.selectChat(item.id)} className={"history-item " + (chat === item.id ? "current" : "")} key={item.id}>
                  <History size={14} /><span>{item.title}</span>
                </button>
              ))
            ) : (
              <p className="history-empty">Your conversations will<br />appear here.</p>
            )}
          </div>
          <div className="side-bottom">
            <p className="menu-label">WORKSPACE</p>
            <Link className={"side-button " + (route === "/network" ? "current" : "")} to="/network" onClick={closeNav}>
              <Network size={17} /><span>Network</span><ArrowUpRight className="side-arrow" size={13} />
            </Link>
            <Link className={"side-button " + (route === "/manifesto" ? "current" : "")} to="/manifesto" onClick={closeNav}>
              <ScrollText size={17} /><span>Manifesto</span><ArrowUpRight className="side-arrow" size={13} />
            </Link>
            <button className="side-button" onClick={() => w.setDialog("settings")}><Settings size={17} /><span>Settings</span></button>
            <div className="side-footer"><i /><span>Intelligence without a kill switch.</span></div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="top-left">
            {!w.sidebar && <button className="icon-button desktop-only" aria-label="Expand sidebar" onClick={() => w.setSidebar(true)}><PanelLeftOpen size={19} /></button>}
            <button className="icon-button mobile-only" aria-label="Open navigation" onClick={() => w.setMobileNav(true)}><Menu size={21} /></button>
            {isChat ? (
              <div className="model-area" ref={w.modelArea}>
                <button className="model-button" onClick={() => w.setPicker(!picker)} aria-expanded={picker}><span>{modeName(mode)}</span><ChevronDown size={14} /></button>
                {picker && <ModelPicker status={status} mode={mode} select={(value) => { w.setMode(value); w.setPicker(false); }} />}
              </div>
            ) : (
              <span className="route-title">{route.slice(1)}</span>
            )}
          </div>
          <div className="top-right">
            <span className={"status-pill " + (status.access === "PAUSED" ? "paused" : "")}><i />{accessLabels[status.access]}</span>
            {showWallet && (
              <button className="wallet-button small-button" onClick={() => { w.setWalletError(""); w.setDialog("wallet"); }}>
                <Wallet size={14} /><span>{wallet ? wallet.slice(0, 4) + "…" + wallet.slice(-4) : "Connect wallet"}</span>
              </button>
            )}
            <span className="header-divider" />
            {status.xUrl ? (
              <a className="social-button" href={status.xUrl} aria-label="HYDRA on X" target="_blank" rel="noreferrer">𝕏</a>
            ) : (
              <button className="social-button" aria-label="X link pending" title="X link pending" disabled>𝕏</button>
            )}
            {status.buyUrl ? (
              <a className="buy-button" href={status.buyUrl} target="_blank" rel="noreferrer">BUY <ArrowUpRight size={13} /></a>
            ) : (
              <button className="buy-button" title="Buy link pending" disabled>BUY <ArrowUpRight size={13} /></button>
            )}
          </div>
        </header>
        {children}
      </div>
      {dialog === "search" && (
        <Dialog title="Search conversations" onClose={() => w.setDialog(null)}>
          <label className="model-search">
            <Search size={17} />
            <input aria-label="Find a conversation" autoFocus value={query} placeholder="Find a conversation…" onChange={(e) => w.setQuery(e.target.value)} />
          </label>
          <div className="dialog-results">
            {recent.length ? (
              recent.map((item) => (
                <button className="side-button" key={item.id} onClick={() => void w.selectChat(item.id)}><History size={16} /><span>{item.title}</span><ArrowRight size={14} /></button>
              ))
            ) : (
              <p className="muted">{query ? "No matching conversations." : "Your conversations will appear here."}</p>
            )}
          </div>
        </Dialog>
      )}
      {dialog === "settings" && (
        <Dialog title="Settings" onClose={() => w.setDialog(null)}>
          <div className="setting-row">
            <div><strong>Wallet</strong><p>{wallet ?? "No wallet connected"}</p></div>
            <button className="small-button" onClick={() => { w.setWalletError(""); w.setDialog("wallet"); }}>Manage</button>
          </div>
          <div className="setting-row">
            <div><strong>Inference Engine</strong><p>{status.provider === "ready" ? "Connected" : status.provider === "unreachable" ? "Temporarily unreachable" : "Awaiting configuration"}</p></div>
          </div>
          {chat && (
            <div className="setting-row">
              <div><strong>Current conversation</strong><p>Delete this chat and its messages.</p></div>
              <button className="small-button" onClick={() => void w.removeCurrentChat()}><Trash2 size={15} />Delete</button>
            </div>
          )}
        </Dialog>
      )}
      {dialog === "wallet" && (
        <Dialog title={wallet ? "Verified wallet" : "Connect wallet"} onClose={() => w.setDialog(null)}>
          <p className="muted">{wallet ?? "Sign a message to verify ownership of your Solana wallet."}</p>
          {status.access === "HOLDERS" && <p className="muted">Holder access requires at least ${status.minimum} worth of HYDRA.</p>}
          {w.walletError && <div className="notice" role="alert">{w.walletError}</div>}
          <div className="wallet-options">
            {wallet ? (
              <button className="small-button" onClick={() => void w.disconnect()}>Disconnect wallet</button>
            ) : (
              (["Phantom", "Solflare"] as const).map((name) => (
                <button className="small-button" key={name} disabled={w.walletBusy} onClick={() => void w.connect(name)}><Wallet size={17} />{name}<ArrowUpRight size={14} /></button>
              ))
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
