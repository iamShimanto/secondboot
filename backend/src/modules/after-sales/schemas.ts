import { z } from "zod";

export const returnItemSchema = z.object({
  orderItemId: z.string().uuid(),
  quantity: z.number().int().min(1),
  reason: z.string().min(1),
  requestedResolution: z.enum(["REFUND", "REPLACEMENT", "REPAIR"]),
});

export const createReturnSchema = z.object({
  orderId: z.string().uuid(),
  items: z.array(returnItemSchema).min(1),
  attachmentIds: z.array(z.string().uuid()).optional(),
});

export const createWarrantyClaimSchema = z.object({
  orderItemId: z.string().uuid(),
  issue: z.string().min(1),
  attachmentIds: z.array(z.string().uuid()).optional(),
});

export const rejectReturnSchema = z.object({
  reason: z.string().min(1),
});

export const inspectReturnSchema = z.object({
  outcome: z.enum(["PASS", "FAIL"]),
  inspectionId: z.string().uuid().optional(),
});

export const resolveReturnSchema = z.object({
  resolution: z.enum(["REFUND", "REPLACEMENT", "REPAIR"]),
  note: z.string().optional(),
});

export const resolveClaimSchema = z.object({
  resolution: z.enum(["REFUND", "REPLACEMENT", "REPAIR"]),
  note: z.string().optional(),
});

export const warrantyPolicyVersionSchema = z.object({
  durationDays: z.number().int().min(1),
  coverage: z.record(z.string(), z.unknown()).optional(),
  exclusions: z.record(z.string(), z.unknown()).optional(),
});

export const createWarrantyPolicySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  versions: z.array(warrantyPolicyVersionSchema).optional(),
});

export const diagnoseJobSchema = z.object({
  diagnosis: z.string().min(1),
  assignedToId: z.string().uuid().optional(),
});

export const completeJobSchema = z.object({
  resolution: z.string().optional(),
});

export type CreateReturnInput = z.infer<typeof createReturnSchema>;
export type CreateWarrantyClaimInput = z.infer<typeof createWarrantyClaimSchema>;
export type RejectReturnInput = z.infer<typeof rejectReturnSchema>;
export type InspectReturnInput = z.infer<typeof inspectReturnSchema>;
export type ResolveReturnInput = z.infer<typeof resolveReturnSchema>;
export type ResolveClaimInput = z.infer<typeof resolveClaimSchema>;
export type CreateWarrantyPolicyInput = z.infer<typeof createWarrantyPolicySchema>;
export type WarrantyPolicyVersionInput = z.infer<typeof warrantyPolicyVersionSchema>;
export type DiagnoseJobInput = z.infer<typeof diagnoseJobSchema>;
export type CompleteJobInput = z.infer<typeof completeJobSchema>;
