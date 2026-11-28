// Permission registry — domain.action, default deny. Seed roles in prisma/seed.ts.
export const PERMISSIONS = [
  "catalog.read", "catalog.create", "catalog.update", "catalog.publish", "catalog.archive",
  "inventory.read", "inventory.create", "inventory.update", "inventory.adjust", "inventory.approve", "inventory.transfer",
  "purchasing.read", "purchasing.create", "purchasing.update", "purchasing.approve", "purchasing.receive",
  "quality.read", "quality.create", "quality.update", "quality.approve", "quality.repair",
  "pricing.read", "pricing.create", "pricing.update",
  "orders.read", "orders.create", "orders.update", "orders.confirm", "orders.cancel",
  "payments.read", "payments.refund", "payments.reconcile",
  "fulfillment.read", "fulfillment.create", "fulfillment.update", "fulfillment.dispatch", "fulfillment.cod",
  "aftersales.read", "aftersales.create", "aftersales.update", "aftersales.approve",
  "finance.read", "finance.create", "finance.update", "finance.approve", "finance.export",
  "crm.read", "crm.create", "crm.update",
  "support.read", "support.create", "support.update",
  "content.read", "content.create", "content.update", "content.publish",
  "admin.read", "admin.staff", "admin.roles", "admin.settings", "admin.audit", "admin.integrations", "admin.jobs",
  "files.read", "files.upload",
] as const;
export type PermissionKey = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  owner: [...PERMISSIONS],
  inventory: ["catalog.read", "inventory.read", "inventory.create", "inventory.update", "inventory.adjust", "inventory.transfer", "orders.read", "fulfillment.read"],
  purchasing: ["catalog.read", "inventory.read", "purchasing.read", "purchasing.create", "purchasing.update", "purchasing.approve", "purchasing.receive", "finance.read"],
  technician: ["catalog.read", "inventory.read", "quality.read", "quality.create", "quality.update", "quality.repair", "aftersales.read"],
  fulfillment: ["orders.read", "orders.update", "orders.confirm", "fulfillment.read", "fulfillment.create", "fulfillment.update", "fulfillment.dispatch", "fulfillment.cod", "inventory.read"],
  finance: ["orders.read", "payments.read", "payments.reconcile", "finance.read", "finance.create", "finance.update", "finance.approve", "finance.export", "fulfillment.cod"],
  support: ["orders.read", "crm.read", "crm.create", "crm.update", "support.read", "support.create", "support.update", "aftersales.read", "aftersales.create", "aftersales.update"],
  content: ["catalog.read", "content.read", "content.create", "content.update", "content.publish"],
};
