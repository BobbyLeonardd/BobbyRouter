import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { exchangeCode, fetchProfile } from "@/lib/google";
import { verifyState, createSession, setSessionCookie } from "@/lib/auth";
import { getDb, nowIso, newId } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin;
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const jar = await cookies();
  const stored = jar.get("br_oauth_state")?.value;
  jar.delete("br_oauth_state");

  if (!code || !state || !stored) {
    return Response.redirect(`${base}/login?error=oauth_failed`, 302);
  }
  const [storedState, sig] = stored.split(".");
  if (storedState !== state || !sig || !verifyState(state, sig)) {
    return Response.redirect(`${base}/login?error=state_mismatch`, 302);
  }

  try {
    const tokens = await exchangeCode(req, code);
    const profile = await fetchProfile(tokens.access_token);
    if (!profile.email || !profile.email_verified) {
      return Response.redirect(`${base}/login?error=email_unverified`, 302);
    }

    const db = getDb();
    let user = db
      .prepare("SELECT id, role FROM users WHERE google_sub = ? OR email = ?")
      .get(profile.sub, profile.email) as { id: string; role: string } | undefined;

    if (user) {
      db.prepare(
        "UPDATE users SET google_sub = ?, name = COALESCE(name, ?), avatar_url = COALESCE(avatar_url, ?) WHERE id = ?",
      ).run(profile.sub, profile.name ?? null, profile.picture ?? null, user.id);
    } else {
      const id = newId();
      db.prepare(
        `INSERT INTO users (id, email, name, avatar_url, google_sub, role, created_at)
         VALUES (?,?,?,?,?,?,?)`,
      ).run(id, profile.email.toLowerCase(), profile.name ?? null, profile.picture ?? null, profile.sub, "user", nowIso());
      user = { id, role: "user" };
    }

    const sid = await createSession(user.id);
    await setSessionCookie(sid);
    return Response.redirect(`${base}/dashboard`, 302);
  } catch {
    return Response.redirect(`${base}/login?error=oauth_failed`, 302);
  }
}
