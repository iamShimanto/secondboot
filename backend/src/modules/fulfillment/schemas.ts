import { z } from "zod";

export const shipmentItemSchema = z.object({
  orderItemId: z.string().uuid(),
  quantity: z.number().int().min(1),
});

export const createShipmentSchema = z.object({
  orderId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  items: z.array(shipmentItemSchema).min(1),
  provider: z.string().optional(),
  shippingOptionId: z.string().optional(),
});

export const packShipmentSchema = z.object({
  weightGrams: z.number().int().min(0).optional(),
  dimensions: z.string().optional(),
});

export const shipmentExceptionSchema = z.object({
  reason: z.string().min(1),
});

export const createCodSettlementSchema = z.object({
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
});

export const settlementAdjustmentSchema = z.object({
  amountMinor: z.number().int(),
  reason: z.string().min(1),
});

export const reconcileCodSettlementSchema = z.object({
  remittedTotalMinor: z.number().int().min(0).optional(),
  adjustments: z.array(settlementAdjustmentSchema).optional(),
});

export type CreateShipmentInput = z.infer<typeof createShipmentSchema>;
export type PackShipmentInput = z.infer<typeof packShipmentSchema>;
export type ShipmentExceptionInput = z.infer<typeof shipmentExceptionSchema>;
export type CreateCodSettlementInput = z.infer<typeof createCodSettlementSchema>;
export type ReconcileCodSettlementInput = z.infer<typeof reconcileCodSettlementSchema>;
