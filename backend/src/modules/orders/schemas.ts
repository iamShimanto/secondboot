import { z } from "zod";

export const paymentAttemptSchema = z.object({
  method: z.enum(["COD", "ONLINE_SSLCOMMERZ", "ONLINE_LOCAL"]),
});

export const orderStatusSchema = z.object({
  toStatus: z.enum([
    "PENDING_PAYMENT",
    "PLACED",
    "CONFIRMED",
    "PROCESSING",
    "PACKED",
    "SHIPPED",
    "DELIVERED",
    "COMPLETED",
    "CANCELLED",
  ]),
});

export const cancelOrderSchema = z.object({
  reason: z.string().min(1).optional(),
});

export type PaymentAttemptInput = z.infer<typeof paymentAttemptSchema>;
export type OrderStatusInput = z.infer<typeof orderStatusSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;
