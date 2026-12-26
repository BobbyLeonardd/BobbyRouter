import Link from "next/link";
import { listModels, listPlans } from "@/lib/billing-public";
import { markup } from "@/lib/models";
import { usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default function Home() {
  const models = listModels();
  const plans = listPlans();
  const m = markup();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const baseHost = appUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const featured = models.filter((x) => x.is_featured).slice(0, 8);
  const showcase = featured.length ? featured : models.slice(0, 8);

  return (
    <>
      <nav className="nav">
        <div className="wrap nav-inner">
          <Link href="/" className="wordmark">
            BobbyRouter
          </Link>
          <div className="nav-links">
            <Link href="#models">Models</Link>
            <Link href="#pricing">Pricing</Link>
            <Link href="#docs">Docs</Link>
            <Link href="/login" className="btn btn-sm">
              Sign in
            </Link>
            <Link href="/signup" className="btn btn-sm btn-primary">
              Start
            </Link>
          </div>
        </div>
      </nav>

      <header className="hero">
        <div className="wrap hero-grid">
          <div>
            <div className="hero-eyebrow">
              <span className="mono">OpenAI-compatible · {models.length} models</span>
            </div>
            <h1 className="display">
              Every model.
              <br />
              One endpoint.
              <br />
              <span className="accent">One bill.</span>
            </h1>
            <p className="lede">
              Point any SDK at <span className="inline-code">{baseHost}/v1</span>. Route across
              frontier and open models through a single key, metered per token, billed monthly or as
              you go.
            </p>
            <div className="hero-actions">
              <Link href="/signup" className="btn btn-primary">
                Create account
              </Link>
              <Link href="#pricing" className="btn">
                See pricing
              </Link>
            </div>
          </div>

          <div className="code">
            <div className="code-head">
              <span>quickstart</span>
              <span>python</span>
            </div>
            <pre className="code-body">
              <span className="c"># pip install openai</span>
              {"\n"}
              <span className="k">from</span> openai <span className="k">import</span> OpenAI
              {"\n\n"}client = OpenAI({"{"}
              {"\n"}  base_url=<span className="s">&quot;https://{baseHost}/v1&quot;</span>,
              {"\n"}  api_key=<span className="s">&quot;br_live_...&quot;</span>,
              {"\n"}
              {"}"}){"\n\n"}resp = client.chat.completions.create({"{"}
              {"\n"}  model=<span className="s">&quot;{showcase[0]?.id ?? "claude-sonnet-5"}&quot;</span>,
              {"\n"}  messages=[{"{"}
              <span className="s">&quot;role&quot;</span>: <span className="s">&quot;user&quot;</span>,{" "}
              <span className="s">&quot;content&quot;</span>: <span className="s">&quot;hi&quot;</span>
              {"}"}],{"\n"}
              {"}"}){"\n\n"}print(resp.choices[0].message.content)
            </pre>
          </div>
        </div>
      </header>

      <section className="section" id="how">
        <div className="wrap">
          <div className="section-head">
            <div>
              <div className="section-index mono">
                <span>01</span>
                <span>Architecture</span>
              </div>
              <h2 className="h1">BobbyRouter sits in front. 9router does the routing.</h2>
            </div>
            <p className="lede">
              One request path, four hops. Keys, quota and billing are enforced before a token is
              ever spent upstream.
            </p>
          </div>

          <div className="arch">
            <div className="arch-row">
              <span className="role">Client</span>
              <span className="what">Your app, SDK, or CLI — any OpenAI-compatible client.</span>
              <span className="where">{baseHost}/v1</span>
            </div>
            <div className="arch-row is-accent">
              <span className="role">BobbyRouter</span>
              <span className="what">
                Verifies the key, checks plan and credit, enforces rate limit, meters tokens.
              </span>
              <span className="where">edge route</span>
            </div>
            <div className="arch-row">
              <span className="role">9router</span>
              <span className="what">
                Translation, combos, fallback chains and provider failover.
              </span>
              <span className="where">internal</span>
            </div>
            <div className="arch-row">
              <span className="role">Providers</span>
              <span className="what">Anthropic, OpenAI, Google, xAI, DeepSeek and open endpoints.</span>
              <span className="where">upstream</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="models">
        <div className="wrap">
          <div className="section-head">
            <div>
              <div className="section-index mono">
                <span>02</span>
                <span>Catalog</span>
              </div>
              <h2 className="h1">{models.length} models, one price list.</h2>            </div>
            <p className="lede">
              Published rates per million tokens. Every model in the catalog is reachable with the
              same key and the same base URL.
            </p>
          </div>

          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th className="num">Input / 1M</th>
                  <th className="num">Output / 1M</th>
                  <th className="num">Context</th>
                </tr>
              </thead>
              <tbody>
                {showcase.map((x) => (
                  <tr key={x.id}>
                    <td className="model-id">{x.display_name}</td>
                    <td className="num">{usd(x.input_cents_per_mtok, m)}</td>
                    <td className="num">{usd(x.output_cents_per_mtok, m)}</td>
                    <td className="num">
                      {x.context_window ? `${Math.round(x.context_window / 1000)}K` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ marginTop: "1rem" }}>
            <Link href="/signup" className="btn btn-sm">
              Browse full catalog
            </Link>
            <span className="mono">Live list served at /v1/models</span>
          </div>
        </div>
      </section>

      <section className="section" id="pricing">
        <div className="wrap">
          <div className="section-head">
            <div>
              <div className="section-index mono">
                <span>03</span>
                <span>Pricing</span>
              </div>
              <h2 className="h1">Subscribe, or pay per token.</h2>
            </div>
            <p className="lede">
              Plans include a monthly credit allowance. Credit is consumed at published token rates.
              No allowance left? Top up or switch to pay-as-you-go.
            </p>
          </div>

          <div className="plans">
            {plans.map((p) => {
              const features: string[] = JSON.parse(p.features);
              return (
                <div key={p.id} className={`plan${p.slug === "pro" ? " featured" : ""}`}>
                  <div className="plan-name">
                    <span>{p.name}</span>
                    {p.slug === "pro" && <span className="accent">Popular</span>}
                  </div>
                  <div className="plan-price">
                    ${(p.price_cents / 100).toFixed(0)}
                    <small>/mo</small>
                  </div>
                  <ul className="plan-features">
                    <li>${(p.credit_cents / 100).toFixed(0)} monthly credit</li>
                    <li>{p.rate_limit_rpm} requests / minute</li>
                    <li>Up to {p.max_keys} API keys</li>
                    {features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <Link href={`/signup?plan=${p.slug}`} className={`btn${p.slug === "pro" ? " btn-primary" : ""}`}>
                    Choose {p.name}
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="row" style={{ marginTop: "1.25rem", justifyContent: "space-between" }}>
            <span className="mono">Pay as you go</span>
            <span className="dim">
              Prepaid balance, no commitment. Charged at the same token rates. Top up any amount from
              $5.
            </span>
          </div>
        </div>
      </section>

      <section className="section" id="docs">
        <div className="wrap">
          <div className="section-head">
            <div>
              <div className="section-index mono">
                <span>04</span>
                <span>Compatibility</span>
              </div>
              <h2 className="h1">Drop-in for anything that speaks OpenAI.</h2>
            </div>
          </div>

          <div className="arch">
            <div className="arch-row">
              <span className="role">Base URL</span>
              <span className="what inline-code" style={{ fontSize: "0.85rem" }}>
                https://{baseHost}/v1
              </span>
              <span className="where">replace api.openai.com</span>
            </div>
            <div className="arch-row">
              <span className="role">Auth</span>
              <span className="what">Authorization: Bearer br_live_…</span>
              <span className="where">per key</span>
            </div>
            <div className="arch-row">
              <span className="role">Endpoints</span>
              <span className="what">
                /chat/completions · /responses · /models · /embeddings · /images/generations ·
                /audio/speech · /audio/transcriptions
              </span>
              <span className="where">passthrough</span>
            </div>
            <div className="arch-row">
              <span className="role">Streaming</span>
              <span className="what">
                Server-sent events, usage reported in the final chunk and metered on close.
              </span>
              <span className="where">SSE</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="wrap footer">
        <span>BobbyRouter — {new Date().getFullYear()}</span>
        <span>{baseHost}</span>
      </footer>
    </>
  );
}
