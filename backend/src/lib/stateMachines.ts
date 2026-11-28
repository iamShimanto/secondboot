// Explicit state machines (spec §8). Every transition is allow-listed; anything
// else is a 409. Tests assert the maps.
export const UNIT_TRANSITIONS: Record<string, string[]> = {
  RECEIVED: ["QUARANTINE", "INSPECTION", "DAMAGED", "SUPPLIER_RETURNED"],
  QUARANTINE: ["INSPECTION", "DAMAGED", "SUPPLIER_RETURNED", "RETIRED"],
  INSPECTION: ["REPAIR", "REINSPECTION", "QC_APPROVED", "DAMAGED", "SUPPLIER_RETURNED"],
  REPAIR: ["REINSPECTION", "DAMAGED"],
  REINSPECTION: ["QC_APPROVED", "REPAIR", "DAMAGED"],
  QC_APPROVED: ["AVAILABLE", "QUARANTINE", "DAMAGED"],
  AVAILABLE: ["RESERVED", "QUARANTINE", "DAMAGED", "RETIRED"],
  RESERVED: ["AVAILABLE", "ALLOCATED", "DAMAGED"],
  ALLOCATED: ["DISPATCHED", "AVAILABLE", "DAMAGED"],
  DISPATCHED: ["SOLD", "QUARANTINE"], // failed delivery -> quarantine -> reinspection
  SOLD: [],
  DAMAGED: ["RETIRED", "SUPPLIER_RETURNED"],
  SUPPLIER_RETURNED: [],
  RETIRED: [],
};

export const ORDER_TRANSITIONS: Record<string, string[]> = {
  PENDING_PAYMENT: ["PLACED", "CANCELLED"],
  PLACED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "CANCELLED"],
  DELIVERED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const PAYMENT_TRANSITIONS: Record<string, string[]> = {
  UNPAID: ["PENDING", "FAILED", "CANCELLED", "EXPIRED"],
  PENDING: ["VERIFIED_PAID", "FAILED", "CANCELLED", "EXPIRED"],
  VERIFIED_PAID: ["PARTIALLY_REFUNDED", "REFUNDED"],
  FAILED: ["PENDING"],
  CANCELLED: [],
  EXPIRED: ["PENDING"],
  PARTIALLY_REFUNDED: ["REFUNDED"],
  REFUNDED: [],
};

export const INSPECTION_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["ASSIGNED", "IN_PROGRESS"],
  ASSIGNED: ["IN_PROGRESS", "DRAFT"],
  IN_PROGRESS: ["PASS", "FAIL"],
  PASS: ["APPROVED", "REINSPECTION_REQUIRED"],
  FAIL: ["REINSPECTION_REQUIRED", "APPROVED"],
  APPROVED: [],
  REINSPECTION_REQUIRED: ["IN_PROGRESS"],
};

export const RETURN_TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ["REVIEW", "REJECTED"],
  REVIEW: ["APPROVED", "REJECTED"],
  APPROVED: ["PICKUP"],
  REJECTED: ["CLOSED"],
  PICKUP: ["RECEIVED"],
  RECEIVED: ["INSPECTED"],
  INSPECTED: ["RESOLUTION_PENDING"],
  RESOLUTION_PENDING: ["REFUNDED", "REPLACED", "REPAIRED"],
  REFUNDED: ["CLOSED"],
  REPLACED: ["CLOSED"],
  REPAIRED: ["CLOSED"],
  CLOSED: [],
};

export const PO_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "CANCELLED"],
  APPROVED: ["PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"],
  PARTIALLY_RECEIVED: ["RECEIVED", "CLOSED", "CANCELLED"],
  RECEIVED: ["CLOSED"],
  CLOSED: [],
  CANCELLED: [],
};

export const LISTING_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["READY", "ARCHIVED"],
  READY: ["PUBLISHED", "DRAFT", "ARCHIVED"],
  PUBLISHED: ["UNPUBLISHED", "ARCHIVED"],
  UNPUBLISHED: ["PUBLISHED", "ARCHIVED"],
  ARCHIVED: [],
};

export function canTransition(map: Record<string, string[]>, from: string, to: string): boolean {
  return (map[from] ?? []).includes(to);
}

export function assertTransition(map: Record<string, string[]>, from: string, to: string, entity: string): void {
  if (!canTransition(map, from, to)) {
    const err = new Error(`Invalid ${entity} transition: ${from} -> ${to}`) as Error & { code?: string; status?: number };
    err.code = "INVALID_TRANSITION";
    err.status = 409;
    throw err;
  }
}
