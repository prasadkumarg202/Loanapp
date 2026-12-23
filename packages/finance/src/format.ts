const inrFull = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const inrPaise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const plain = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** ₹12,34,567 — Indian digit grouping, whole rupees. */
export function formatINR(value: number, opts: { paise?: boolean } = {}): string {
  if (!Number.isFinite(value)) return "—";
  return opts.paise ? inrPaise.format(value) : inrFull.format(Math.round(value));
}

/** Compact Indian notation: ₹45.5 L, ₹1.2 Cr. */
export function formatINRCompact(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${plain.format(Math.round((abs / 1e7) * 100) / 100)} Cr`;
  if (abs >= 1e5) return `${sign}₹${plain.format(Math.round((abs / 1e5) * 100) / 100)} L`;
  return formatINR(value);
}

export function formatNumberIN(value: number): string {
  return plain.format(value);
}

export function formatTenure(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts: string[] = [];
  if (y) parts.push(`${y} yr${y === 1 ? "" : "s"}`);
  if (m) parts.push(`${m} mo`);
  return parts.join(" ") || "0 mo";
}
