import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { googleConfigured } from "@/lib/google";
import { listPublicModels } from "@/lib/models";
import { AuthForm } from "@/components/auth-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  const params = await searchParams;
  const modelCount = listPublicModels().length;

  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Link href="/" className="wordmark">
          BobbyRouter
        </Link>
        <div>
          <p className="mono" style={{ marginBottom: "1rem" }}>
            One endpoint
          </p>
          <h1 className="h1" style={{ marginBottom: "1rem" }}>
            {modelCount} models,
            <br />
            one key.
          </h1>
          <p className="lede" style={{ fontSize: "0.95rem" }}>
            Sign in to manage keys, watch spend, and change plans.
          </p>
        </div>
        <p className="mono">OpenAI-compatible gateway</p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div>
            <p className="mono" style={{ marginBottom: "0.75rem" }}>
              Sign in
            </p>
            <h2 className="h2">Welcome back.</h2>
          </div>

          <AuthForm
            mode="login"
            googleEnabled={googleConfigured()}
            errorCode={params.error}
            next={params.next}
          />

          <p className="dim" style={{ fontSize: "0.9rem" }}>
            No account?{" "}
            <Link href="/signup" className="accent">
              Create one
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
