"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ERROR_COPY: Record<string, string> = {
  google_not_configured: "Google sign-in is not configured on this instance.",
  oauth_failed: "Google sign-in failed. Try again or use email.",
  state_mismatch: "Sign-in session expired. Start again.",
  email_unverified: "Your Google email is not verified.",
};

type Props = {
  mode: "login" | "signup";
  googleEnabled: boolean;
  errorCode?: string;
  next?: string;
  planSlug?: string;
};

export function AuthForm({ mode, googleEnabled, errorCode, next, planSlug }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(errorCode ? ERROR_COPY[errorCode] ?? "Sign-in failed." : null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, name, plan: planSlug }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      router.push(next && next.startsWith("/") ? next : data.redirect ?? "/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && <div className="alert alert-error">{error}</div>}

      {googleEnabled && (
        <>
          <a href="/api/auth/google" className="btn" style={{ width: "100%" }}>
            Continue with Google
          </a>
          <div className="divider">or</div>
        </>
      )}

      <form onSubmit={submit} className="form-stack">
        {mode === "signup" && (
          <div className="field">
            <label htmlFor="name">Name</label>
            <input
              id="name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Optional"
              autoComplete="name"
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            autoComplete="email"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "signup" ? "At least 8 characters" : ""}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            minLength={mode === "signup" ? 8 : undefined}
            required
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 44 }}>
          {busy ? "Working…" : mode === "login" ? "Sign in" : "Create account"}
        </button>
      </form>
    </>
  );
}
