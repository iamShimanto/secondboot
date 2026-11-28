import { z } from "zod";

export const customerNoteSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export const ticketSchema = z.object({
  orderId: z.string().uuid().optional(),
  subject: z.string().trim().min(3).max(200),
  body: z.string().trim().min(1).max(10000),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
});

export const ticketMessageSchema = z.object({
  body: z.string().trim().min(1).max(10000),
});

export const ticketAssignSchema = z.object({
  assigneeId: z.string().uuid(),
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(1).max(200),
  dateOfBirth: z.string().date().optional(),
});

export const addressSchema = z.object({
  recipient: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(6).max(20),
  division: z.string().trim().min(1).max(100),
  district: z.string().trim().min(1).max(100),
  area: z.string().trim().max(200).optional(),
  lines: z.string().trim().min(1).max(500),
  postalCode: z.string().trim().max(20).optional(),
  type: z.enum(["HOME", "OFFICE", "OTHER"]).optional(),
});

export const addressPatchSchema = addressSchema.partial().extend({
  isDefault: z.boolean().optional(),
});

export const wishlistSchema = z.object({
  listingId: z.string().uuid(),
});

export const preferenceSchema = z.object({
  channel: z.enum(["EMAIL", "SMS", "IN_APP"]),
  category: z.string().trim().min(1).max(100),
  enabled: z.boolean(),
});

export type CustomerNoteInput = z.infer<typeof customerNoteSchema>;
export type TicketInput = z.infer<typeof ticketSchema>;
export type TicketMessageInput = z.infer<typeof ticketMessageSchema>;
export type TicketAssignInput = z.infer<typeof ticketAssignSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type AddressInput = z.infer<typeof addressSchema>;
export type AddressPatchInput = z.infer<typeof addressPatchSchema>;
export type WishlistInput = z.infer<typeof wishlistSchema>;
export type PreferenceInput = z.infer<typeof preferenceSchema>;
