import { authenticate, errorResponse, forwardFromRequest, modelsResponse } from "@/lib/gateway";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;

  // Catalog discovery is served locally so upstream prefixes and duplicates stay hidden.
  if (req.method === "GET" && path.join("/") === "models") {
    const auth = authenticate(req);
    if (!auth.ok) return errorResponse(auth.status, auth.error, auth.type);
    return modelsResponse();
  }

  const auth = authenticate(req);
  if (!auth.ok) return errorResponse(auth.status, auth.error, auth.type);
  return forwardFromRequest(req, path, auth.userId, auth.key.id);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
