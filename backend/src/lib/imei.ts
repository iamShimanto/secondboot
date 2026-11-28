// IMEI: 15 digits, Luhn check.
export function isValidImei(value: string): boolean {
  const d = value.replace(/[\s-]/g, "");
  if (!/^\d{15}$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let n = Number(d[14 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

export function luhnCheckDigit(prefix14: string): string {
  if (!/^\d{14}$/.test(prefix14)) throw new Error("IMEI prefix must be 14 digits");
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let n = Number(prefix14[13 - i]);
    // position from right (check digit will be position 0): prefix digit i from right is at odd position
    if (i % 2 === 0) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return String((10 - (sum % 10)) % 10);
}

export function normalizeIdentifier(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]/g, "");
}
