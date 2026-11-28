/** Money is integer paisa (BDT minor units). Never use floats for money. */
export function formatBDT(paisa: number | bigint | string | null | undefined): string {
  if (paisa === null || paisa === undefined) return "—";
  const n = typeof paisa === "bigint" ? Number(paisa) : Number(paisa);
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n / 100);
}

/** Display a UTC ISO timestamp in Asia/Dhaka. Storage stays UTC. */
export function formatDhakaDate(
  iso: string | null | undefined,
  opts?: Intl.DateTimeFormatOptions,
): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(opts ?? {}),
  }).format(d);
}

export function formatDhakaDateTime(iso: string | null | undefined): string {
  return formatDhakaDate(iso, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Mask a serial/IMEI for public display: show last 4 chars only. */
export function maskIdentifier(value: string | null | undefined): string {
  if (!value) return "—";
  const v = value.trim();
  if (v.length <= 4) return "••••";
  return `••••${v.slice(-4)}`;
}

export function normalizePhoneBD(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("880")) return `+${digits}`;
  if (digits.startsWith("0")) return `+880${digits.slice(1)}`;
  if (digits.length === 10) return `+880${digits}`;
  return input;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
