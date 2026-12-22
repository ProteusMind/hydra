import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownToLine, BrainCircuit, ChartNoAxesCombined, Check, CircleHelp, Code2, Copy, Database, Eye, FileText, Globe2, Layers3,
  Network, PanelTop, PenLine, Search, Sparkles, X, Zap,
} from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import hljs from "highlight.js/lib/common";
import { modes } from "@/lib/hydra/catalog";
import type { Message } from "@/lib/hydra/api";
import type { Status } from "@/lib/hydra/types";

export const artUrl = "/hydra.png";
export const icons = {
  core: Layers3, flash: Zap, reason: BrainCircuit, code: Code2, build: PanelTop, vision: Eye, imagine: Sparkles,
  research: Globe2, creative: PenLine, markets: ChartNoAxesCombined, alpha: Network, documents: FileText,
};
export const modeName = (id: string) =>
  id.startsWith("openai:") ? id.slice(7) : "HYDRA " + (modes.find((mode) => mode.id === id)?.label ?? "Core");

export function Mark({ size = 34 }: { size?: number }) {
  return (
    <div className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <img src={artUrl} alt="" />
    </div>
  );
}
export function ModelPicker({ status, mode, select }: { status: Status; mode: string; select: (mode: string) => void }) {
  const [query, setQuery] = useState("");
  const needle = query.toLowerCase();
  const entries = modes.filter((item) => (item.label + " " + item.description).toLowerCase().includes(needle));
  const native = status.native.filter((item) => item.includes(needle));
  return (
    <div className="model-popover">
      <label className="model-search">
        <Search size={15} />
        <input placeholder="Search models or capabilities" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="model-scroll">
        <p className="menu-label">HYDRA SPECIALIZATIONS</p>
        {entries.map((item) => {
          const Icon = icons[item.id];
          const enabled = status.modes.some((row) => row.id === item.id && row.enabled);
          return (
            <button className="model-option" key={item.id} onClick={() => select(item.id)} aria-current={mode === item.id}>
              <span className="option-icon"><Icon size={17} /></span>
              <span><strong>HYDRA {item.label}</strong><small>{item.description}</small></span>
              {mode === item.id ? <Check size={15} /> : !enabled ? <span className="model-inactive">Inactive</span> : null}
            </button>
          );
        })}
        {!!native.length && <p className="menu-label">AVAILABLE MODELS</p>}
        {native.map((item) => (
          <button className="model-option" key={item} onClick={() => select("openai:" + item)}>
            <span className="option-icon"><Database size={16} /></span>
            <strong>{item}</strong>
            {mode === "openai:" + item && <Check size={15} />}
          </button>
        ))}
        {!entries.length && !native.length && <p className="empty-small">No matching models.</p>}
      </div>
    </div>
  );
}
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node?.open) node?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="dialog"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === dialog.current) onClose(); }}
    >
      <section>
        <div className="dialog-heading">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={onClose}><X size={19} /></button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
function CodeBlock({ className, children }: { className?: string | undefined; children?: ReactNode }) {
  const language = className?.match(/language-([\w-]+)/)?.[1];
  if (!language) return <code className={className}>{children}</code>;
  const value = String(children).replace(/\n$/, "");
  const html = hljs.getLanguage(language) ? hljs.highlight(value, { language, ignoreIllegals: true }).value : null;
  return <code className={className}>{html ? <span dangerouslySetInnerHTML={{ __html: html }} /> : value}</code>;
}
export function downloadSource(source: string) {
  const url = URL.createObjectURL(new Blob([source], { type: "text/html" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "hydra-build.html";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// The preview shows generated HTML and CSS only: its frame is fully sandboxed and scripts are blocked.
// The downloaded file keeps its scripts.
const csp =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'\">";
export function MessageBody({ message }: { message: Message }) {
  const [preview, setPreview] = useState(false);
  const source = message.mode === "build" ? message.content.match(/```html\s*\n([\s\S]+?)```/i)?.[1] : null;
  return (
    <>
      <div className="markdown">
        <Markdown
          remarkPlugins={[remarkGfm]}
          components={{
            code: ({ className, children }) => <CodeBlock className={className}>{children}</CodeBlock>,
            a: ({ children, href }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
            img: ({ alt }) => <span>{alt}</span>,
          }}
        >
          {message.content}
        </Markdown>
      </div>
      {message.imageUrl && <img className="generated-image" src={message.imageUrl} alt="Generated with HYDRA" />}
      {source && (
        <div className="build-output">
          <button className="small-button" onClick={() => setPreview(!preview)}><Eye size={15} />{preview ? "Hide preview" : "Live preview"}</button>
          <button className="small-button" onClick={() => downloadSource(source)}><ArrowDownToLine size={15} />Download HTML</button>
          {preview && <iframe title="Generated website preview" sandbox="" referrerPolicy="no-referrer" srcDoc={csp + source} />}
        </div>
      )}
      {!!message.citations?.length && (
        <div className="citations">
          {message.citations.map((c) => (
            <a href={c.url} target="_blank" rel="noreferrer" key={c.url}><Globe2 size={13} />{c.title}</a>
          ))}
        </div>
      )}
    </>
  );
}
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="icon-button"
      aria-label={label}
      title={copied ? "Copied" : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
}
export function Countdown({ status }: { status: Status }) {
  // The clock starts after the page loads in the browser, so the server and the browser never disagree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (status.access !== "PUBLIC") return null;
  if (!status.launchAt) return <span className="countdown"><CircleHelp size={13} />Launch countdown pending</span>;
  if (!status.autoHolders) return <span className="countdown">Public access open</span>;
  if (now === null) return <span className="countdown">Public access ends soon</span>;
  const seconds = Math.max(0, Math.ceil((Date.parse(status.launchAt) + 86_400_000 - now) / 1000));
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((value) => String(value).padStart(2, "0")).join(":");
  return <span className="countdown">Public access ends in <time>{parts}</time></span>;
}
