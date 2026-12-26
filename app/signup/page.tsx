import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { googleConfigured } from "@/lib/google";
import { planBySlug } from "@/lib/billing-public";
import { AuthForm } from "@/components/auth-form";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  const params = await searchParams;
  const plan = params.plan ? planBySlug(params.plan) : null;

  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Link href="/" className="wordmark">
          BobbyRouter
        </Link>
        <div>
          <p className="mono" style={{ marginBottom: "1rem" }}>
            {plan ? `${plan.name} plan` : "Create account"}
          </p>
          <h1 className="h1" style={{ marginBottom: "1rem" }}>
            Ship in
            <br />
            one request.
          </h1>
          <p className="lede" style={{ fontSize: "0.95rem" }}>
            {plan
              ? `$${(plan.credit_cents / 100).toFixed(0)} of credit is added the moment you sign up.`
              : "No card required to start. Add credit whenever you need it."}
          </p>
        </div>
        <p className="mono">Pay as you go · Monthly plans</p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div>
            <p className="mono" style={{ marginBottom: "0.75rem" }}>
              {plan ? plan.name : "Sign up"}
            </p>
            <h2 className="h2">Create your account.</h2>
          </div>

          <AuthForm
            mode="signup"
            googleEnabled={googleConfigured()}
            errorCode={params.error}
            planSlug={plan?.slug}
          />

          <p className="dim" style={{ fontSize: "0.9rem" }}>
            Already have an account?{" "}
            <Link href="/login" className="accent">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
