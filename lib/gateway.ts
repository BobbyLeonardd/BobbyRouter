import { findByRawKey, touchKey, type ApiKeyRow } from "./keys";
import { balanceCents, rateLimitFor, requestsLastMinute, addLedger } from "./billing";
import { recordUsage, resolveUpstreamId, toPublicName, listPublicModels, markup } from "./models";
import { newId } from "./db";

const UPSTREAM = () => process.env.ROUTER_UPSTREAM_URL ?? "http://127.0.0.1:20128";
const MASTER = () => {
  const k = process.env.ROUTER_MASTER_KEY;
  if (!k) throw new Error("ROUTER_MASTER_KEY is not set");
  return k;
};

export type AuthResult =
  | { ok: true; key: ApiKeyRow; userId: string }
  | { ok: false; status: number; error: string; type: string };

export function extractKey(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return req.headers.get("x-api-key");
}

export function authenticate(req: Request): AuthResult {
  const raw = extractKey(req);
  if (!raw) {
    return {
      ok: false,
      status: 401,
      error: "Missing API key. Send Authorization: Bearer br_live_...",
      type: "invalid_request_error",
    };
  }
  const key = findByRawKey(raw);
  if (!key) {
    return { ok: false, status: 401, error: "Invalid or revoked API key.", type: "invalid_request_error" };
  }
  const gate = quotaGate(key.user_id);
  if (gate) return gate;

  touchKey(key.id);
  return { ok: true, key, userId: key.user_id };
}

/** Balance + rate limit check. Shared by the public gateway and the playground. */
export function quotaGate(userId: string): Extract<AuthResult, { ok: false }> | null {
  if (balanceCents(userId) <= 0) {
    return {
      ok: false,
      status: 402,
      error: "Insufficient credit. Top up or renew your plan at /dashboard/billing.",
      type: "insufficient_quota",
    };
  }
  const limit = rateLimitFor(userId);
  if (requestsLastMinute(userId) >= limit) {
    return {
      ok: false,
      status: 429,
      error: `Rate limit exceeded: ${limit} requests per minute.`,
      type: "rate_limit_error",
    };
  }
  return null;
}

export function errorResponse(status: number, message: string, type: string): Response {
  return Response.json(
    { error: { message, type, code: status } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

function meter(
  userId: string,
  keyId: string,
  upstreamId: string,
  prompt: number,
  completion: number,
  status: string,
  started: number,
) {
  const publicName = toPublicName(upstreamId);
  const cost = recordUsage({
    userId,
    apiKeyId: keyId,
    model: publicName,
    priceModelId: upstreamId,
    promptTokens: prompt,
    completionTokens: completion,
    status,
    latencyMs: Date.now() - started,
  });
  if (cost > 0) addLedger(userId, -cost, "usage", newId(), `${publicName} ${prompt}+${completion} tok`);
}

/** Pull prompt/completion counts out of a parsed JSON body. */
function usageFrom(body: unknown): { prompt: number; completion: number; model?: string } {
  const b = body as { usage?: { prompt_tokens?: number; completion_tokens?: number }; model?: string } | null;
  return {
    prompt: b?.usage?.prompt_tokens ?? 0,
    completion: b?.usage?.completion_tokens ?? 0,
    model: b?.model,
  };
}

/** Scans SSE chunks for a usage object without buffering the whole stream. */
function meterStream(
  body: ReadableStream<Uint8Array>,
  userId: string,
  keyId: string,
  requestedModel: string,
  started: number,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  let tail = "";
  let prompt = 0;
  let completion = 0;
  let settled = false;

  const settle = (status: string) => {
    if (settled) return;
    settled = true;
    meter(userId, keyId, requestedModel, prompt, completion, status, started);
  };

  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        settle("ok");
        controller.close();
        return;
      }
      const text = tail + decoder.decode(value, { stream: true });
      const idx = text.lastIndexOf('"usage"');
      if (idx !== -1) {
        const window = text.slice(idx, idx + 400);
        const p = window.match(/"prompt_tokens"\s*:\s*(\d+)/);
        const c = window.match(/"completion_tokens"\s*:\s*(\d+)/);
        if (p) prompt = Number(p[1]);
        if (c) completion = Number(c[1]);
      }
      tail = text.slice(-512);
      controller.enqueue(value);
    },
    cancel(reason) {
      settle("cancelled");
      return reader.cancel(reason);
    },
  });
}

type ForwardInput = {
  userId: string;
  keyId: string;
  path: string;
  method: string;
  search: string;
  contentType: string;
  accept: string;
  payload?: string;
};

/**
 * Core forward: sends to 9router with the master key, meters the result.
 * Both the public /v1 gateway and the playground funnel through here.
 */
export async function forward(input: ForwardInput): Promise<Response> {
  const started = Date.now();
  let model = "unknown";
  let payload = input.payload;

  if (payload) {
    try {
      const parsed = JSON.parse(payload);
      const requested = typeof parsed.model === "string" ? parsed.model : null;
      if (!requested) {
        return errorResponse(400, "model is required.", "invalid_request_error");
      }

      // Customers send public names; the upstream needs the prefixed id.
      const upstreamId = resolveUpstreamId(requested);
      if (!upstreamId) {
        return errorResponse(
          404,
          `Model "${requested}" is not in the catalog. GET /v1/models for the current list.`,
          "model_not_found",
        );
      }
      model = upstreamId;
      parsed.model = upstreamId;

      // Ask upstream to report usage on the final SSE chunk so streaming is billable.
      if (parsed.stream === true && !parsed.stream_options) {
        parsed.stream_options = { include_usage: true };
      }
      payload = JSON.stringify(parsed);
    } catch {
      return errorResponse(400, "Request body is not valid JSON.", "invalid_request_error");
    }
  }

  const headers = new Headers();
  headers.set("authorization", `Bearer ${MASTER()}`);
  headers.set("content-type", input.contentType || "application/json");
  headers.set("accept", input.accept || "*/*");

  let upstream: Response;
  try {
    upstream = await fetch(`${UPSTREAM()}/v1/${input.path}${input.search}`, {
      method: input.method,
      headers,
      body: payload,
      // @ts-expect-error duplex is required for streamed request bodies in undici
      duplex: payload ? "half" : undefined,
    });
  } catch (err) {
    return errorResponse(502, `Upstream router unreachable: ${(err as Error).message}`, "upstream_error");
  }

  const contentType = upstream.headers.get("content-type") ?? "";
  const isStream = contentType.includes("text/event-stream");

  if (isStream && upstream.body) {
    return new Response(meterStream(upstream.body, input.userId, input.keyId, model, started), {
      status: upstream.status,
      headers: { "content-type": contentType, "cache-control": "no-store" },
    });
  }

  const raw = await upstream.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Non-JSON upstream error body — pass through, meter zero.
  }
  const u = usageFrom(parsed);
  meter(
    input.userId,
    input.keyId,
    model,
    u.prompt,
    u.completion,
    upstream.ok ? "ok" : "error",
    started,
  );

  // Customers never see upstream ids: rewrite the echoed model name.
  let out = raw;
  if (parsed && typeof parsed === "object" && "model" in parsed) {
    out = JSON.stringify({ ...(parsed as Record<string, unknown>), model: toPublicName(model) });
  }

  return new Response(out, {
    status: upstream.status,
    headers: { "content-type": contentType || "application/json", "cache-control": "no-store" },
  });
}

/** Public model list. Served from the catalog so duplicates and prefixes stay hidden. */
export function modelsResponse(): Response {
  const models = listPublicModels().map((m) => ({
    id: m.public_name,
    object: "model" as const,
    owned_by: m.provider,
    context_length: m.context_window ?? undefined,
    pricing: {
      input_per_mtok_usd: Number(((m.input_cents_per_mtok * markup()) / 100).toFixed(6)),
      output_per_mtok_usd: Number(((m.output_cents_per_mtok * markup()) / 100).toFixed(6)),
    },
  }));
  return Response.json({ object: "list", data: models }, { headers: { "cache-control": "no-store" } });
}

export function forwardFromRequest(req: Request, path: string[], userId: string, keyId: string) {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  return (hasBody ? req.text() : Promise.resolve(undefined)).then((payload) =>
    forward({
      userId,
      keyId,
      path: path.join("/"),
      method,
      search: url.search,
      contentType: req.headers.get("content-type") ?? "",
      accept: req.headers.get("accept") ?? "",
      payload,
    }),
  );
}
