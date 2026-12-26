import { getCurrentUser } from "@/lib/auth";
import { listPublicModels, markup } from "@/lib/models";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const m = markup();
  const models = listPublicModels().map((x) => ({
    id: x.public_name,
    provider: x.provider,
    display_name: x.display_name,
    input_cents_per_mtok: Math.round(x.input_cents_per_mtok * m * 100) / 100,
    output_cents_per_mtok: Math.round(x.output_cents_per_mtok * m * 100) / 100,
    context_window: x.context_window,
  }));
  return Response.json({ models, markup: m });
}
