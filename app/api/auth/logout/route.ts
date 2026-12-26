import { cookies } from "next/headers";
import { clearSessionCookie, destroySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const jar = await cookies();
  const sid = jar.get("br_session")?.value;
  if (sid) destroySession(sid);
  await clearSessionCookie();
  return Response.json({ ok: true });
}
