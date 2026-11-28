import { describe, expect, it } from "vitest";
import { allocateDiscount, applyPercentDiscount, formatBDT, fromPaisa, mulQty, percentOf, toPaisa } from "../lib/money";
import { isValidImei, luhnCheckDigit, normalizeIdentifier } from "../lib/imei";
import { isValidBDPhone, maskPhone, normalizePhone } from "../lib/phone";
import { assertTransition, canTransition, LISTING_TRANSITIONS, ORDER_TRANSITIONS, PAYMENT_TRANSITIONS, RETURN_TRANSITIONS, UNIT_TRANSITIONS } from "../lib/stateMachines";
import { validateAttributes } from "../lib/validate";
import { PERMISSIONS, ROLE_PERMISSIONS } from "../config/permissions";

describe("money (integer paisa)", () => {
  it("converts BDT display to paisa with half-up rounding", () => {
    expect(toPaisa("85000")).toBe(8500000n);
    expect(toPaisa("85.50")).toBe(8550n);
    expect(toPaisa("0.015")).toBe(2n); // 1.5 paisa rounds up
    expect(toPaisa("0.014")).toBe(1n);
  });
  it("formats paisa back to BDT", () => {
    expect(fromPaisa(8550n)).toBe("85.50");
    expect(formatBDT(8500000n)).toBe("৳85000.00");
  });
  it("multiplies line totals exactly", () => {
    expect(mulQty(45000n, 3)).toBe(135000n);
    expect(() => mulQty(100n, 1.5)).toThrow();
  });
  it("computes percent discounts with cap", () => {
    expect(percentOf(100000n, 10)).toBe(10000n);
    expect(applyPercentDiscount(100000n, 10)).toBe(90000n);
    expect(() => percentOf(100n, 101)).toThrow();
  });
  it("allocates a discount across lines summing exactly", () => {
    const out = allocateDiscount([10000n, 20000n, 30000n], 1000n);
    expect(out.reduce((a, b) => a + b, 0n)).toBe(1000n);
    expect(out).toEqual([167n, 333n, 500n]);
  });
});

describe("phone (BD +880)", () => {
  it("normalizes local, 0-prefixed and +880 forms", () => {
    expect(normalizePhone("01712345678")).toBe("+8801712345678");
    expect(normalizePhone("+8801712345678")).toBe("+8801712345678");
    expect(normalizePhone("8801712345678")).toBe("+8801712345678");
    expect(normalizePhone("01712 345 678")).toBe("+8801712345678");
  });
  it("rejects invalid numbers", () => {
    expect(normalizePhone("01234567890")).toBeNull();
    expect(normalizePhone("0171234567")).toBeNull();
    expect(isValidBDPhone("01712345678")).toBe(true);
  });
  it("masks for logs", () => {
    expect(maskPhone("+8801712345678")).toBe("+88017***678");
  });
});

describe("IMEI (Luhn)", () => {
  it("validates a known-good IMEI", () => {
    expect(isValidImei("490154203237518")).toBe(true);
    expect(isValidImei("490154203237519")).toBe(false);
    expect(isValidImei("123")).toBe(false);
  });
  it("computes the check digit", () => {
    expect(luhnCheckDigit("49015420323751")).toBe("8");
  });
  it("normalizes identifiers", () => {
    expect(normalizeIdentifier(" ab-12 cd ")).toBe("AB12CD");
  });
});

describe("state machines", () => {
  it("allows legal unit transitions and blocks illegal ones", () => {
    expect(canTransition(UNIT_TRANSITIONS, "AVAILABLE", "RESERVED")).toBe(true);
    expect(canTransition(UNIT_TRANSITIONS, "AVAILABLE", "SOLD")).toBe(false);
    expect(canTransition(UNIT_TRANSITIONS, "SOLD", "AVAILABLE")).toBe(false);
    expect(canTransition(UNIT_TRANSITIONS, "DISPATCHED", "QUARANTINE")).toBe(true); // failed delivery
    expect(() => assertTransition(UNIT_TRANSITIONS, "SOLD", "AVAILABLE", "unit")).toThrow(/Invalid unit transition/);
  });
  it("orders cannot skip states", () => {
    expect(canTransition(ORDER_TRANSITIONS, "PLACED", "SHIPPED")).toBe(false);
    expect(canTransition(ORDER_TRANSITIONS, "PACKED", "SHIPPED")).toBe(true);
    expect(canTransition(PAYMENT_TRANSITIONS, "VERIFIED_PAID", "REFUNDED")).toBe(true);
    expect(canTransition(PAYMENT_TRANSITIONS, "UNPAID", "VERIFIED_PAID")).toBe(false);
    expect(canTransition(RETURN_TRANSITIONS, "REQUESTED", "REFUNDED")).toBe(false);
    expect(canTransition(LISTING_TRANSITIONS, "DRAFT", "PUBLISHED")).toBe(false);
  });
});

describe("attribute validation", () => {
  const defs = [
    { key: "ram_gb", type: "INTEGER", required: true },
    { key: "cpu", type: "TEXT", required: true },
    { key: "refresh_hz", type: "INTEGER", required: false, validation: { min: 60, max: 360 } },
    { key: "panel", type: "SINGLE_SELECT", required: false, validation: { allowedValues: ["IPS", "OLED", "VA"] } },
  ];
  it("rejects missing required attributes", () => {
    expect(validateAttributes({ cpu: "i5" }, defs)).toContain("ram_gb is required");
  });
  it("rejects out-of-range and invalid select values", () => {
    const errs = validateAttributes({ ram_gb: 16, cpu: "i5", refresh_hz: 30, panel: "TN" }, defs);
    expect(errs).toContain("refresh_hz must be >= 60");
    expect(errs).toContain("panel has an invalid value");
  });
  it("accepts valid values", () => {
    expect(validateAttributes({ ram_gb: 16, cpu: "i5", refresh_hz: 144, panel: "IPS" }, defs)).toEqual([]);
  });
});

describe("RBAC registry", () => {
  it("owner holds every permission, staff roles are scoped", () => {
    expect((ROLE_PERMISSIONS.owner ?? []).length).toBe(PERMISSIONS.length);
    expect(ROLE_PERMISSIONS.technician).toContain("quality.create");
    expect(ROLE_PERMISSIONS.technician).not.toContain("quality.approve"); // QC approval is a separate approver, not the inspecting technician
    expect(ROLE_PERMISSIONS.technician).not.toContain("finance.approve");
    expect(ROLE_PERMISSIONS.finance).not.toContain("catalog.publish");
    expect(ROLE_PERMISSIONS.support).toContain("support.create");
    // every role permission must exist in the registry
    for (const perms of Object.values(ROLE_PERMISSIONS)) {
      for (const p of perms) expect(PERMISSIONS).toContain(p);
    }
  });
});
