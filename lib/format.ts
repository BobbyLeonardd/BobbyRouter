/** Prices are stored in cents per 1M tokens; show dollars with sane precision. */
export function usd(centsPerMtok: number, markupFactor = 1): string {
  const dollars = (centsPerMtok * markupFactor) / 100;
  if (dollars === 0) return "Free";
  if (dollars < 0.1) return `$${dollars.toFixed(3)}`;
  if (dollars < 1) return `$${dollars.toFixed(2)}`;
  return `$${dollars.toFixed(2)}`;
}

/** Money in cents to dollars, always two decimals. */
export function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function compactTokens(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}
