// Shared checkout DTOs for the frontend.
// Mirrors src/modules/checkout/schemas.ts — no DB imports, Zod only.

import { z } from "zod";

export const addressSchema = z.object({
  recipient: z.string().min(1),
  phone: z.string().min(1),
  division: z.string().min(1),
  district: z.string().min(1),
  area: z.string().optional(),
  lines: z.string().min(1),
  postalCode: z.string().optional(),
});

export const contactSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().min(1),
});

/** Price a cart before ordering (shipping + discounts preview). */
export const quoteSchema = z.object({
  cartId: z.string().uuid(),
  address: addressSchema,
  shippingOptionId: z.string().optional(),
  couponCode: z.string().optional(),
});

/** Place the order from a priced quote. */
export const createOrderSchema = z.object({
  quoteId: z.string().uuid(),
  cartId: z.string().uuid(),
  contact: contactSchema,
  address: addressSchema,
  paymentMethod: z.enum(["COD", "ONLINE_SSLCOMMERZ", "ONLINE_LOCAL"]),
  acceptedTermsVersion: z.string().min(1),
});

export type AddressInput = z.infer<typeof addressSchema>;
export type ContactInput = z.infer<typeof contactSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
