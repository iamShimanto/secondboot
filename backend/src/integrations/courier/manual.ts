// Manual courier adapter — no third-party courier is integrated yet.
// Shipments are handed to a courier by staff outside the system; this adapter
// only mints deterministic manual tracking refs and reads shipment state
// back from the database. It calls no external endpoint.
import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma";

export interface CourierCreateInput {
  shipmentId: string;
  orderNumber: string;
  recipientName: string;
  recipientPhone: string;
  address: string;
  codAmountMinor?: bigint | null;
}

export interface CourierCreateResult {
  courierRef: string;
  trackingRef: string;
  provider: string;
}

export interface CourierTrackResult {
  trackingRef: string;
  status: string;
  provider: string;
  dispatchedAt: Date | null;
  deliveredAt: Date | null;
  events: { status: string; occurredAt: Date; eventKey: string }[];
}

export interface CourierCancelResult {
  cancelled: boolean;
  note: string;
}

export interface CourierAdapter {
  name: string;
  create(input: CourierCreateInput): Promise<CourierCreateResult>;
  track(trackingRef: string): Promise<CourierTrackResult>;
  cancel(shipmentId: string): Promise<CourierCancelResult>;
}

export const manualCourierAdapter: CourierAdapter = {
  name: "manual",

  async create(input: CourierCreateInput): Promise<CourierCreateResult> {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const trackingRef = `SB-MAN-${suffix}`;
    return { courierRef: trackingRef, trackingRef, provider: "manual" };
  },

  async track(trackingRef: string): Promise<CourierTrackResult> {
    const shipment = await prisma.shipment.findFirst({
      where: { trackingRef },
      include: { courierEvents: { orderBy: { occurredAt: "asc" } } },
    });
    if (!shipment) {
      return { trackingRef, status: "NOT_FOUND", provider: "manual", dispatchedAt: null, deliveredAt: null, events: [] };
    }
    return {
      trackingRef,
      status: shipment.status,
      provider: shipment.provider,
      dispatchedAt: shipment.dispatchedAt,
      deliveredAt: shipment.deliveredAt,
      events: shipment.courierEvents.map((e) => ({ status: e.status, occurredAt: e.occurredAt, eventKey: e.eventKey })),
    };
  },

  async cancel(shipmentId: string): Promise<CourierCancelResult> {
    const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
    if (!shipment) return { cancelled: false, note: "Shipment not found" };
    if (shipment.status === "DELIVERED") return { cancelled: false, note: "Delivered shipments cannot be cancelled" };
    // A manual courier booking is a phone call, not an API call — staff cancel
    // it with the courier directly and record the outcome as a courier event.
    await prisma.courierEvent.create({
      data: {
        shipmentId,
        provider: "manual",
        eventKey: `MANUAL-CANCEL-${randomUUID().slice(0, 8)}`,
        status: "CANCEL_REQUESTED",
        payload: { note: "Manual cancellation requested by staff; confirm with the courier by phone." },
      },
    });
    return { cancelled: true, note: "Cancellation requested with the manual courier. Confirm by phone and update the shipment status." };
  },
};
