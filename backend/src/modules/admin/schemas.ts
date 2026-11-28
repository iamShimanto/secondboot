import { Prisma } from "@prisma/client";
import { z } from "zod";

export const staffCreateSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(1).max(200),
  roleNames: z.array(z.string().trim().min(1)).min(1),
  warehouseIds: z.array(z.string().uuid()).optional(),
});

/** Staff edit form (PATCH /admin/staff/:id): name/email only. Role changes
 * stay on PATCH /admin/staff/:id/roles (permission "admin.roles"), so a
 * staff edit can never escalate privileges through this route. */
export const staffPatchSchema = z
  .object({
    fullName: z.string().trim().min(1).max(200).optional(),
    email: z.string().email().max(254).optional(),
  })
  .refine((v) => v.fullName !== undefined || v.email !== undefined, {
    message: "Provide fullName or email to update",
  });

export const staffRolesSchema = z.object({
  roleNames: z.array(z.string().trim().min(1)).min(1),
});

export const roleCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  permissionKeys: z.array(z.string().trim().min(1)),
});

export const rolePermissionsSchema = z.object({
  permissionKeys: z.array(z.string().trim().min(1)),
});

export const SETTING_KEYS = ["tax_rate_percent", "shipping_flat_paisa", "store_name", "support_email", "cod_enabled", "maintenance_mode"] as const;

export const settingSchema = z.object({
  key: z.string(),
  value: z.custom<Prisma.InputJsonValue>((v) => v !== undefined, "value is required"),
});

export const shippingZoneSchema = z.object({
  name: z.string().trim().min(1).max(200),
  divisions: z.array(z.string().trim().min(1)).min(1),
});

export const shippingRateSchema = z.object({
  minOrderMinor: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/) ]).transform((v) => BigInt(v)),
  priceMinor: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/) ]).transform((v) => BigInt(v)),
  freeAboveMinor: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/) ]).transform((v) => BigInt(v)).optional(),
  version: z.number().int().positive().optional(),
});

/** Runtime guard for the JSON values an integration config may hold. */
export function isJsonValue(v: unknown): v is Prisma.InputJsonValue {
  if (v === null) return true;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return true;
  if (Array.isArray(v)) return v.every(isJsonValue);
  if (typeof v === "object") return Object.values(v as Record<string, unknown>).every(isJsonValue);
  return false;
}

export const jsonValueSchema = z.custom<Prisma.InputJsonValue>((v) => isJsonValue(v), "must be a JSON value");

export const integrationPatchSchema = z.object({
  status: z.enum(["ENABLED", "DISABLED", "TESTING"]),
  // Integration config is JSON but must never hold secrets (checked in the service).
  config: z.record(z.string(), jsonValueSchema).optional(),
  secretReference: z.string().trim().max(500).optional(),
});

export const featureFlagSchema = z.object({
  enabled: z.boolean(),
});

export type StaffCreateInput = z.infer<typeof staffCreateSchema>;
export type StaffPatchInput = z.infer<typeof staffPatchSchema>;
export type StaffRolesInput = z.infer<typeof staffRolesSchema>;
export type RoleCreateInput = z.infer<typeof roleCreateSchema>;
export type RolePermissionsInput = z.infer<typeof rolePermissionsSchema>;
export type SettingInput = z.infer<typeof settingSchema>;
export type ShippingZoneInput = z.infer<typeof shippingZoneSchema>;
export type ShippingRateInput = z.infer<typeof shippingRateSchema>;
export type IntegrationPatchInput = z.infer<typeof integrationPatchSchema>;
export type FeatureFlagInput = z.infer<typeof featureFlagSchema>;
