/**
 * Price heuristic for catalog seeding.
 *
 * Upstream 9router exposes model ids but not list prices, and providers change
 * rates constantly. Rather than ship a hand-maintained table that goes stale,
 * infer a tier from the model id and use it as a starting point. Every value is
 * editable in Admin → Catalog, so this only needs to be roughly right.
 *
 * Units: cents per 1M tokens.
 */

type Tier = { input: number; output: number };

const TIERS: Record<string, Tier> = {
  // Flagship reasoning models
  opus: { input: 1500, output: 7500 },
  "gpt-6": { input: 250, output: 1000 },
  "gpt-5": { input: 125, output: 1000 },
  "grok-4": { input: 300, output: 1500 },
  "gemini-3-1-pro": { input: 125, output: 1000 },
  "gemini-3-pro": { input: 125, output: 1000 },
  // Workhorse models
  sonnet: { input: 300, output: 1500 },
  "gemini-3": { input: 30, output: 250 },
  "gemini-2": { input: 10, output: 40 },
  "deepseek-v4-pro": { input: 55, output: 220 },
  "deepseek-v4": { input: 14, output: 28 },
  "glm-5": { input: 60, output: 220 },
  "glm-4": { input: 15, output: 60 },
  "kimi-k2": { input: 60, output: 250 },
  "minimax-m3": { input: 30, output: 120 },
  "qwen3": { input: 20, output: 80 },
  "qwen-3": { input: 20, output: 80 },
  // Small / fast
  haiku: { input: 80, output: 400 },
  flash: { input: 10, output: 40 },
  lite: { input: 7, output: 30 },
  nano: { input: 5, output: 20 },
  mini: { input: 15, output: 60 },
  // Embeddings and misc
  embedding: { input: 2, output: 0 },
  tts: { input: 0, output: 1500 },
  image: { input: 0, output: 4000 },
};

const FREE: Tier = { input: 0, output: 0 };
const FALLBACK: Tier = { input: 50, output: 200 };

/** Longest key first, so `gemini-3-1-pro` wins over `gemini-3`. */
const ORDERED = Object.keys(TIERS).sort((a, b) => b.length - a.length);

export function suggestPrice(modelId: string): Tier {
  const id = modelId.toLowerCase();
  if (id.includes(":free") || id.includes("-free") || id.endsWith("/free")) return FREE;
  for (const key of ORDERED) {
    if (id.includes(key)) return TIERS[key];
  }
  return FALLBACK;
}
