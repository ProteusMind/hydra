import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowUp, ArrowUpRight, ChevronDown, Code2, FileText, Globe2, Paperclip, RotateCw, Sparkles, Square, X } from "lucide-react";
import { artUrl, CopyButton, Countdown, Mark, MessageBody, modeName } from "./ui";
import { extensions, useWorkspace } from "./workspace";

const suggestionCards = [
  { title: "Research a topic", detail: "Find answers with sources", icon: Globe2, mode: "research", prompt: "Research the latest developments in " },
  { title: "Build something", detail: "Write code or create a site", icon: Code2, mode: "build", prompt: "Build a responsive website for " },
  { title: "Generate an image", detail: "Turn an idea into a visual", icon: Sparkles, mode: "imagine", prompt: "Create an image of " },
];

export function ChatPage() {
  const w = useWorkspace();
  const { status, messages, active, files, prompt, preparing, mode, picker, alert, setCaptcha, widget } = w;
  const bottom = useRef<HTMLDivElement>(null);
  const captchaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, active]);
  useEffect(() => {
    const node = captchaRef.current;
    if (!node || !status.turnstile || !status.siteKey) return;
    let cancelled = false;
    const render = () => {
      const turnstile = extensions().turnstile;
      if (!cancelled && !widget.current && turnstile) {
        widget.current = turnstile.render(node, {
          sitekey: status.siteKey, action: "generate", theme: "dark",
          callback: (value: string) => setCaptcha(value), "expired-callback": () => setCaptcha(""), "error-callback": () => setCaptcha(""),
        });
      }
    };
    let script = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.dataset["turnstile"] = "true";
      document.head.append(script);
    }
    const loaded = script;
    loaded.addEventListener("load", render);
    render();
    return () => {
      cancelled = true;
      loaded.removeEventListener("load", render);
      if (widget.current) extensions().turnstile?.remove(widget.current);
      widget.current = undefined;
    };
  }, [status.turnstile, status.siteKey, setCaptcha, widget]);

  return (
    <main className={"chat-main " + (messages.length ? "has-messages" : "empty-chat")}>
      {!messages.length ? (
        <div className="hero">
          <div className="hero-art">
            <img src={artUrl} alt="HYDRA, a white five-headed serpent" fetchPriority="high" />
            <span className="orbit orbit-outer" /><span className="orbit orbit-inner" />
            <span className="art-point point-one" /><span className="art-point point-two" /><span className="art-point point-three" /><span className="art-point point-four" />
          </div>
          <p className="eyebrow hero-eyebrow"><span /> HYDRA INTELLIGENCE</p>
          <h1>Many heads. <em>One intelligence.</em></h1>
          <p className="hero-description">A community-funded AI workspace built on Solana.</p>
        </div>
      ) : (
        <div className="conversation" aria-live="polite">
          {messages.map((message, index) => (
            <article className={"message " + message.role} key={message.id}>
              {message.role === "assistant" && (
                <div className="assistant-heading"><Mark size={30} /><span title={message.model ?? undefined}>{modeName(message.mode ?? mode)}</span></div>
              )}
              {message.role === "assistant" && !message.content && !message.imageUrl ? (
                <p className="muted">{active ? "Generating…" : "Response interrupted."}</p>
              ) : (
                <MessageBody message={message} />
              )}
              {message.role === "assistant" && !!message.content && (
                <div className="message-controls">
                  <CopyButton value={message.content} />
                  {index === messages.length - 1 && !active && (
                    <button className="icon-button" title="Regenerate" aria-label="Regenerate" onClick={() => void w.submit(true)}><RotateCw size={15} /></button>
                  )}
                </div>
              )}
            </article>
          ))}
          <div ref={bottom} />
        </div>
      )}
      <div className="entry-area">
        {alert && (
          <div className="notice chat-notice" role="status">
            {alert}
            <button className="icon-button" onClick={() => w.setAlert("")} aria-label="Dismiss message"><X size={15} /></button>
          </div>
        )}
        <form className="composer" onSubmit={(e) => { e.preventDefault(); void w.submit(); }}>
          {!!files.length && (
            <div className="attachment-list">
              {files.map((file, i) => (
                <span key={file.name + i}>
                  <FileText size={14} />{file.name}
                  <button type="button" aria-label={"Remove " + file.name} onClick={() => w.setFiles(files.filter((_, index) => index !== i))}><X size={14} /></button>
                </span>
              ))}
            </div>
          )}
          <textarea
            ref={w.composer} value={prompt} placeholder="Ask HYDRA anything..." aria-label="Prompt" rows={2} maxLength={16000}
            onChange={(e) => w.setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void w.submit(); } }}
          />
          <div className="composer-tools">
            <div className="composer-left">
              <input
                ref={w.fileInput} type="file" multiple hidden
                accept="image/png,image/jpeg,image/webp,.pdf,.txt,.md,.csv,.tsv,.json,.log,.js,.ts,.py,.html,.css,.xml,.yaml,.yml"
                onChange={(e) => void w.addFiles(e.target.files)}
              />
              <button className="attach-button" type="button" onClick={() => w.fileInput.current?.click()} disabled={preparing}>
                <Paperclip size={16} /><span>{preparing ? "Reading…" : "Attach"}</span>
              </button>
              <span className="composer-divider" />
              <button type="button" className="mini-mode" onClick={() => { w.setPicker(!picker); w.modelArea.current?.querySelector("button")?.focus(); }}>
                <Sparkles size={14} />{modeName(mode).replace(/^HYDRA /, "")}<ChevronDown size={12} />
              </button>
            </div>
            {active ? (
              <button className="send-button" type="button" aria-label="Stop generation" onClick={w.stop}><Square size={15} fill="currentColor" /></button>
            ) : (
              <button className="send-button" type="submit" aria-label="Send message" disabled={preparing || (!prompt.trim() && !files.length)}><ArrowUp size={20} /></button>
            )}
          </div>
        </form>
        {status.turnstile && <div ref={captchaRef} className="captcha" />}
        {!messages.length ? (
          <div className="suggestions">
            {suggestionCards.map((card) => (
              <button key={card.title} onClick={() => w.focusPrompt(card.prompt, card.mode)}>
                <span className="suggestion-icon"><card.icon size={17} /></span>
                <span><strong>{card.title}</strong><small>{card.detail}</small></span>
                <ArrowUpRight className="suggestion-arrow" size={14} />
              </button>
            ))}
          </div>
        ) : (
          <p className="composer-note">HYDRA can make mistakes. Verify important information.</p>
        )}
      </div>
      {!messages.length && (
        <footer className="chat-footer">
          <div className="footer-details">
            <span className="contract">
              <span className="contract-label">CA</span>
              <span>{status.mint ? status.mint.slice(0, 8) + "…" + status.mint.slice(-7) : "Contract pending"}</span>
              {status.mint && <CopyButton value={status.mint} label="Copy token contract address" />}
            </span>
            <span className="footer-separator" />
            <Countdown status={status} />
          </div>
          <Link to="/network">Explore the network <ArrowDownRight size={13} /></Link>
        </footer>
      )}
    </main>
  );
}
