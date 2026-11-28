// Money: integer paisa (BDT minor units) only. Never use floats for money.
// JSON: bigint is serialized as a decimal string by the app's JSON replacer.
export type Paisa = bigint;

export function toPaisa(bdt: number | string): bigint {
  // Accepts "1234.56" or 1234.56 (display input) -> paisa, half-up rounding.
  const s = typeof bdt === "number" ? String(bdt) : bdt.trim();
  if (!/^-?\d+(\.\d{1,3})?$/.test(s)) throw new Error(`Invalid money amount: ${s}`);
  const neg = s.startsWith("-");
  const abs = neg ? s.slice(1) : s;
  const [whole, frac = ""] = abs.split(".");
  const fracPadded = (frac + "000").slice(0, 3);
  const thousandths = BigInt(whole ?? "0") * 1000n + BigInt(fracPadded);
  // round half-up to paisa (100 paisa = 1 BDT = 1000 thousandths)
  const rounded = (thousandths + 5n) / 10n;
  return neg ? -rounded : rounded;
}

export function fromPaisa(paisa: bigint): string {
  const neg = paisa < 0n;
  const abs = neg ? -paisa : paisa;
  return `${neg ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

export function formatBDT(paisa: bigint): string {
  return `৳${fromPaisa(paisa)}`;
}

export function add(a: bigint, b: bigint): bigint { return a + b; }
export function sub(a: bigint, b: bigint): bigint { return a - b; }
export function mulQty(unitPrice: bigint, qty: number): bigint {
  if (!Number.isInteger(qty) || qty < 0) throw new Error("quantity must be a non-negative integer");
  return unitPrice * BigInt(qty);
}

/** Percent discount: amount * pct / 100, rounded half-up, capped at amount. pct 0..100. */
export function percentOf(amount: bigint, pct: number): bigint {
  if (pct < 0 || pct > 100) throw new Error("percent out of range");
  if (amount <= 0n) return 0n;
  return (amount * BigInt(Math.round(pct * 100)) + 5000n) / 10000n;
}

export function applyPercentDiscount(amount: bigint, pct: number): bigint {
  const d = percentOf(amount, pct);
  return d > amount ? 0n : amount - d;
}

/** Split a discount across lines proportionally (largest-remainder), sum == discount. */
export function allocateDiscount(lineTotals: bigint[], discount: bigint): bigint[] {
  const total = lineTotals.reduce((a, b) => a + b, 0n);
  if (total <= 0n || discount <= 0n) return lineTotals.map(() => 0n);
  const capped = discount > total ? total : discount;
  const shares = lineTotals.map((lt) => (lt * capped) / total);
  let remainder = capped - shares.reduce((a, b) => a + b, 0n);
  const order = lineTotals
    .map((lt, i) => ({ i, rem: (lt * capped) % total }))
    .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : 0));
  const out = [...shares];
  for (const { i } of order) {
    if (remainder <= 0n) break;
    out[i] = (out[i] ?? 0n) + 1n;
    remainder -= 1n;
  }
  return out;
}

export function assertNonNegative(amount: bigint, field: string): void {
  if (amount < 0n) throw new Error(`${field} must not be negative`);
}
