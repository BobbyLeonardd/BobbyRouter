import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { buildAuthUrl, googleConfigured, newState } from "@/lib/google";
import { signState } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin;
  if (!googleConfigured()) {
    return Response.redirect(`${base}/login?error=google_not_configured`, 302);
  }
  const state = newState();
  const jar = await cookies();
  jar.set("br_oauth_state", `${state}.${signState(state)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return Response.redirect(buildAuthUrl(req, state), 302);
}
