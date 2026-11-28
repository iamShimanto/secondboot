// Bangladesh phone normalization to +8801XXXXXXXXX.
export function normalizePhone(raw: string): string | null {
  if (!raw) return null;
  let d = raw.replace(/[\s\-()]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("880")) d = d.slice(3);
  else if (d.startsWith("0")) d = d.slice(1);
  if (!/^1[3-9]\d{8}$/.test(d)) return null;
  return `+880${d}`;
}

export function isValidBDPhone(raw: string): boolean {
  return normalizePhone(raw) !== null;
}

export function maskPhone(phone: string): string {
  // +8801XXX-XXX123 — never log full numbers.
  if (phone.length < 6) return "***";
  return `${phone.slice(0, 6)}***${phone.slice(-3)}`;
}
