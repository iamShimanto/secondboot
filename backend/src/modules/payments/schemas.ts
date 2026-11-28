import { z } from "zod";

export const refundItemSchema = z.object({
  orderItemId: z.string().uuid(),
  qty: z.number().int().min(1),
  amountMinor: z.number().int().min(0),
});

export const createRefundSchema = z.object({
  paymentId: z.string().uuid(),
  items: z.array(refundItemSchema).min(1),
  reason: z.string().min(1),
});

export const approveRefundSchema = z.object({
  manualRefund: z.boolean().optional(),
  note: z.string().optional(),
});

export const rejectRefundSchema = z.object({
  reason: z.string().min(1).optional(),
});

export const reconcilePaymentSchema = z.object({
  reason: z.string().min(1).optional(),
});

export type RefundItemInput = z.infer<typeof refundItemSchema>;
export type CreateRefundInput = z.infer<typeof createRefundSchema>;
export type ApproveRefundInput = z.infer<typeof approveRefundSchema>;
export type RejectRefundInput = z.infer<typeof rejectRefundSchema>;
export type ReconcilePaymentInput = z.infer<typeof reconcilePaymentSchema>;
