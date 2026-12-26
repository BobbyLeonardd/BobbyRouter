import { NextRequest } from "next/server";
import { verifyPassword, createSession, setSessionCookie } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

type UserRow = { id: string; password_hash: string | null };

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!email || !password) {
    return Response.json({ error: "Email and password are required." }, { status: 400 });
  }

  const db = getDb();
  const user = db.prepare("SELECT id, password_hash FROM users WHERE email = ?").get(email) as
    | UserRow
    | undefined;

  // Same message for unknown email and wrong password.
  if (!user?.password_hash || !verifyPassword(password, user.password_hash)) {
    return Response.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  const sid = await createSession(user.id);
  await setSessionCookie(sid);
  return Response.json({ ok: true, redirect: "/dashboard" });
}
