"use client";

import { useEffect, useRef, useState } from "react";

type Model = { id: string; provider: string; display_name: string };
type Msg = { role: "user" | "assistant"; content: string };

export default function PlaygroundPage() {
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) => {
        setModels(d.models ?? []);
        if (d.models?.length) setModel(d.models[0].id);
      })
      .catch(() => setError("Could not load model list."));
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || !model || busy) return;

    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setError(null);
    setMeta(null);

    try {
      const res = await fetch("/api/playground", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, messages: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Request failed.");
        return;
      }
      const reply = data?.choices?.[0]?.message?.content ?? "(empty response)";
      setMessages([...next, { role: "assistant", content: reply }]);
      const u = data?.usage;
      if (u) setMeta(`${u.prompt_tokens} in · ${u.completion_tokens} out`);
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Playground
          </p>
          <h1 className="h2">Send a request.</h1>
        </div>
        <div className="row">
          <select
            className="input"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            style={{ minWidth: 260 }}
            aria-label="Model"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <span className="mono">Conversation</span>
            {meta && <span className="mono">{meta}</span>}
          </div>

          <div className="chat-log" ref={logRef}>
            {messages.length === 0 && (
              <p className="empty" style={{ padding: "1rem 0" }}>
                Nothing sent yet. Playground calls are metered against your balance.
              </p>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                <span className="who">{m.role}</span>
                <span className="text">{m.content}</span>
              </div>
            ))}
            {busy && (
              <div className="msg assistant">
                <span className="who">assistant</span>
                <span className="text faint">Thinking…</span>
              </div>
            )}
          </div>

          <form onSubmit={send} className="panel-body" style={{ borderTop: "1px solid var(--line)" }}>
            <div className="row" style={{ alignItems: "flex-end" }}>
              <textarea
                className="input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask anything… (Enter to send, Shift+Enter for newline)"
                rows={3}
                style={{ flex: "1 1 300px", height: "auto", padding: "0.7rem 0.85rem", resize: "vertical" }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(e);
                  }
                }}
              />
              <button className="btn btn-primary" type="submit" disabled={busy || !input.trim()}>
                {busy ? "Sending…" : "Send"}
              </button>
            </div>
            {error && <div className="alert alert-error" style={{ marginTop: "0.75rem" }}>{error}</div>}
          </form>
        </section>

        <p className="mono">
          Calls run through your active key · metered at published token rates
        </p>
      </div>
    </>
  );
}
