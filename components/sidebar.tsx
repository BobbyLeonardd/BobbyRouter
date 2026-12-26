"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/keys", label: "API keys" },
  { href: "/dashboard/playground", label: "Playground" },
  { href: "/dashboard/usage", label: "Usage" },
  { href: "/dashboard/billing", label: "Billing" },
  { href: "/dashboard/models", label: "Models" },
];

const ADMIN_LINKS = [
  { href: "/dashboard/admin", label: "Admin" },
  { href: "/dashboard/admin/models", label: "Catalog" },
  { href: "/dashboard/admin/plans", label: "Plans" },
  { href: "/dashboard/admin/users", label: "Users" },
];

export function Sidebar({ isAdmin, email }: { isAdmin: boolean; email: string }) {
  const path = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const link = (href: string, label: string) => (
    <Link
      key={href}
      href={href}
      className={`side-link${path === href ? " active" : ""}`}
    >
      {label}
    </Link>
  );

  return (
    <aside className="sidebar">
      <Link href="/" className="wordmark">
        BobbyRouter
      </Link>

      <div className="side-group">
        <p className="mono">Console</p>
        {LINKS.map((l) => link(l.href, l.label))}
      </div>

      {isAdmin && (
        <div className="side-group">
          <p className="mono">Admin</p>
          {ADMIN_LINKS.map((l) => link(l.href, l.label))}
        </div>
      )}

      <div className="side-foot">
        <span className="mono" style={{ textTransform: "none", letterSpacing: 0 }}>
          {email}
        </span>
        <button className="btn btn-sm" onClick={logout} style={{ alignSelf: "flex-start" }}>
          Sign out
        </button>
      </div>
    </aside>
  );
}
