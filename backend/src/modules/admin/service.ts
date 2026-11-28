import { Prisma } from "@prisma/client";
import argon2 from "argon2";
import { prisma } from "../../lib/prisma";
import { conflict, notFound, unprocessable } from "../../lib/http";
import { auditLog } from "../../lib/audit";
import { PERMISSIONS } from "../../config/permissions";
import { SETTING_KEYS } from "./schemas";
import type { IntegrationPatchInput, RoleCreateInput, ShippingRateInput, ShippingZoneInput, StaffCreateInput, StaffPatchInput } from "./schemas";

const safeStaffSelect = {
  id: true,
  email: true,
  phone: true,
  status: true,
  verifiedAt: true,
  createdAt: true,
  staffProfile: { select: { id: true, fullName: true, employeeCode: true, mfaRequired: true } },
  roles: { select: { role: { select: { id: true, name: true } } } },
} as const;

// ---------- Staff ----------

export async function listStaff(limit: number, offset: number) {
  const where = { roles: { some: {} } };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, select: safeStaffSelect, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.user.count({ where }),
  ]);
  return { rows, total };
}

export async function createStaff(input: StaffCreateInput, actorId: string, requestId: string) {
  const emailNormalized = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { emailNormalized } });
  if (existing) throw conflict(`User ${input.email} already exists`);
  const roles = await prisma.role.findMany({ where: { name: { in: input.roleNames } } });
  if (roles.length !== new Set(input.roleNames).size) throw unprocessable("One or more roleNames do not exist");
  if (input.warehouseIds?.length) {
    const warehouses = await prisma.warehouse.findMany({ where: { id: { in: input.warehouseIds } }, select: { id: true } });
    if (warehouses.length !== new Set(input.warehouseIds).size) throw unprocessable("One or more warehouseIds do not exist");
  }
  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { email: input.email.trim(), emailNormalized, passwordHash, status: "ACTIVE" },
    });
    await tx.staffProfile.create({ data: { userId: created.id, fullName: input.fullName, mfaRequired: true } });
    await tx.userRole.createMany({ data: roles.map((r) => ({ userId: created.id, roleId: r.id, assignedById: actorId })) });
    if (input.warehouseIds?.length) {
      const profile = await tx.staffProfile.findUniqueOrThrow({ where: { userId: created.id } });
      await tx.staffWarehouseScope.createMany({ data: input.warehouseIds.map((wid) => ({ staffProfileId: profile.id, warehouseId: wid })) });
    }
    return created;
  });
  await auditLog({ actorId, action: "staff.create", entityType: "User", entityId: user.id, diff: { email: emailNormalized, roleNames: input.roleNames.join(",") }, requestId });
  const full = await prisma.user.findUnique({ where: { id: user.id }, select: safeStaffSelect });
  return full;
}

/** Staff edit (PATCH /admin/staff/:id): full name (StaffProfile) and email
 * (User + normalized form). Email moves are rejected when another user
 * already holds the address. Role changes are deliberately not accepted
 * here — they go through PATCH /:id/roles with "admin.roles". */
export async function updateStaff(userId: string, input: StaffPatchInput, actorId: string, requestId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
  if (!user) throw notFound("Staff user not found");
  if (input.email !== undefined) {
    const emailNormalized = input.email.trim().toLowerCase();
    const clash = await prisma.user.findUnique({ where: { emailNormalized } });
    if (clash && clash.id !== userId) throw conflict(`User ${input.email} already exists`);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { email: input.email!.trim(), emailNormalized } });
      if (input.fullName !== undefined) {
        await tx.staffProfile.upsert({
          where: { userId },
          update: { fullName: input.fullName },
          create: { userId, fullName: input.fullName, mfaRequired: true },
        });
      }
    });
  } else if (input.fullName !== undefined) {
    await prisma.staffProfile.upsert({
      where: { userId },
      update: { fullName: input.fullName },
      create: { userId, fullName: input.fullName, mfaRequired: true },
    });
  }
  await auditLog({ actorId, action: "staff.update", entityType: "User", entityId: userId, diff: { ...(input.fullName !== undefined ? { fullName: input.fullName } : {}), ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() } : {}) }, requestId });
  return prisma.user.findUnique({ where: { id: userId }, select: safeStaffSelect });
}

export async function replaceStaffRoles(userId: string, roleNames: string[], actorId: string, requestId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw notFound("Staff user not found");
  const roles = await prisma.role.findMany({ where: { name: { in: roleNames } } });
  if (roles.length !== new Set(roleNames).size) throw unprocessable("One or more roleNames do not exist");
  await prisma.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId } });
    await tx.userRole.createMany({ data: roles.map((r) => ({ userId, roleId: r.id, assignedById: actorId })) });
    // Privilege change revokes every live session.
    await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  });
  await auditLog({ actorId, action: "staff.roles.replace", entityType: "User", entityId: userId, diff: { roleNames: roleNames.join(",") }, requestId });
  return prisma.user.findUnique({ where: { id: userId }, select: safeStaffSelect });
}

export async function revokeStaffSessions(userId: string, actorId: string, requestId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw notFound("Staff user not found");
  const result = await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await auditLog({ actorId, action: "staff.sessions.revoke", entityType: "User", entityId: userId, diff: { revokedCount: result.count }, requestId });
  return { userId, revokedCount: result.count };
}

// ---------- Roles & permissions ----------

export async function listRoles() {
  return prisma.role.findMany({
    include: { permissions: { include: { permission: { select: { id: true, key: true, domain: true, action: true } } } }, _count: { select: { users: true } } },
    orderBy: { name: "asc" },
  });
}

export function listPermissionRegistry() {
  return PERMISSIONS.map((key) => {
    const [domain, action] = key.split(".");
    return { key, domain, action };
  });
}

function assertKnownPermissions(keys: string[]): void {
  const unknown = keys.filter((k) => !(PERMISSIONS as readonly string[]).includes(k));
  if (unknown.length > 0) throw unprocessable(`Unknown permission keys: ${unknown.join(", ")}`);
}

export async function createRole(input: RoleCreateInput, actorId: string, requestId: string) {
  assertKnownPermissions(input.permissionKeys);
  const existing = await prisma.role.findUnique({ where: { name: input.name } });
  if (existing) throw conflict(`Role ${input.name} already exists`);
  const permissions = await prisma.permission.findMany({ where: { key: { in: input.permissionKeys } } });
  const role = await prisma.$transaction(async (tx) => {
    const created = await tx.role.create({ data: { name: input.name, description: input.description } });
    await tx.rolePermission.createMany({ data: permissions.map((p) => ({ roleId: created.id, permissionId: p.id })) });
    return created;
  });
  await auditLog({ actorId, action: "role.create", entityType: "Role", entityId: role.id, diff: { name: input.name }, requestId });
  return prisma.role.findUnique({ where: { id: role.id }, include: { permissions: { include: { permission: true } } } });
}

export async function replaceRolePermissions(roleId: string, permissionKeys: string[], actorId: string, requestId: string) {
  assertKnownPermissions(permissionKeys);
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) throw notFound("Role not found");
  const permissions = await prisma.permission.findMany({ where: { key: { in: permissionKeys } } });
  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId } });
    await tx.rolePermission.createMany({ data: permissions.map((p) => ({ roleId, permissionId: p.id })) });
  });
  await auditLog({ actorId, action: "role.permissions.replace", entityType: "Role", entityId: roleId, diff: { permissionKeys: permissionKeys.join(",") }, requestId });
  return prisma.role.findUnique({ where: { id: roleId }, include: { permissions: { include: { permission: true } } } });
}

// ---------- Audit logs ----------

export async function listAuditLogs(filters: { actorId?: string; entityType?: string; action?: string }, limit: number, offset: number) {
  const where: { actorId?: string; entityType?: string; action?: string } = {};
  if (filters.actorId) where.actorId = filters.actorId;
  if (filters.entityType) where.entityType = filters.entityType;
  if (filters.action) where.action = filters.action;
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({ where, include: { actor: { select: { id: true, email: true } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.auditLog.count({ where }),
  ]);
  return { rows, total };
}

// ---------- Settings ----------

export async function listSettings() {
  return prisma.appSetting.findMany({ orderBy: { key: "asc" } });
}

export async function updateSetting(key: string, value: Prisma.InputJsonValue, actorId: string, requestId: string) {
  if (!(SETTING_KEYS as readonly string[]).includes(key)) {
    throw unprocessable(`Setting key not allowed: ${key}. Allowed: ${SETTING_KEYS.join(", ")}`);
  }
  const record = await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
  await auditLog({ actorId, action: "setting.update", entityType: "AppSetting", entityId: record.id, diff: { key }, requestId });
  return record;
}

// ---------- Shipping zones & rates ----------

export async function listShippingZones() {
  return prisma.shippingZone.findMany({ include: { rates: { orderBy: { version: "desc" } } }, orderBy: { name: "asc" } });
}

export async function createShippingZone(input: ShippingZoneInput, actorId: string, requestId: string) {
  const existing = await prisma.shippingZone.findUnique({ where: { name: input.name } });
  if (existing) throw conflict(`Shipping zone ${input.name} already exists`);
  const created = await prisma.shippingZone.create({ data: { name: input.name, divisions: input.divisions } });
  await auditLog({ actorId, action: "shipping_zone.create", entityType: "ShippingZone", entityId: created.id, diff: { name: input.name }, requestId });
  return created;
}

export async function listShippingRates(zoneId: string) {
  const zone = await prisma.shippingZone.findUnique({ where: { id: zoneId } });
  if (!zone) throw notFound("Shipping zone not found");
  return prisma.shippingRate.findMany({ where: { zoneId }, orderBy: { version: "desc" } });
}

export async function createShippingRate(zoneId: string, input: ShippingRateInput, actorId: string, requestId: string) {
  const zone = await prisma.shippingZone.findUnique({ where: { id: zoneId } });
  if (!zone) throw notFound("Shipping zone not found");
  const latest = await prisma.shippingRate.findFirst({ where: { zoneId }, orderBy: { version: "desc" } });
  const version = input.version ?? (latest?.version ?? 0) + 1;
  const created = await prisma.$transaction(async (tx) => {
    await tx.shippingRate.updateMany({ where: { zoneId, active: true }, data: { active: false } });
    return tx.shippingRate.create({
      data: { zoneId, version, minOrderMinor: input.minOrderMinor, priceMinor: input.priceMinor, freeAboveMinor: input.freeAboveMinor ?? null, active: true },
    });
  });
  await auditLog({ actorId, action: "shipping_rate.create", entityType: "ShippingRate", entityId: created.id, diff: { zoneId, version }, requestId });
  return created;
}

// ---------- Integrations ----------

const SECRET_KEY_PATTERN = /password|secret|api[-_ ]?key|token|private/i;

export async function listIntegrations() {
  return prisma.integrationConfig.findMany({ orderBy: { provider: "asc" } });
}

export async function updateIntegration(provider: string, input: IntegrationPatchInput, actorId: string, requestId: string) {
  if (input.config) {
    const badKeys = Object.keys(input.config).filter((k) => SECRET_KEY_PATTERN.test(k));
    if (badKeys.length > 0) {
      throw unprocessable(`Integration config must not contain secrets (rejected keys: ${badKeys.join(", ")}). Store secrets as a secretReference such as 'env:SSLCOMMERZ_STORE_ID'.`);
    }
  }
  const record = await prisma.integrationConfig.upsert({
    where: { provider },
    update: { status: input.status, ...(input.config !== undefined ? { config: input.config } : {}), ...(input.secretReference !== undefined ? { secretReference: input.secretReference } : {}) },
    create: { provider, status: input.status, config: input.config ?? Prisma.JsonNull, secretReference: input.secretReference ?? null },
  });
  await auditLog({ actorId, action: "integration.update", entityType: "IntegrationConfig", entityId: record.id, diff: { provider, status: input.status }, requestId });
  return record;
}

export async function testIntegration(provider: string, actorId: string, requestId: string) {
  const record = await prisma.integrationConfig.findUnique({ where: { provider } });
  const configured =
    Boolean(record?.secretReference) ||
    Boolean(record?.config && Object.keys(record.config as Record<string, unknown>).length > 0) ||
    (provider === "sslcommerz" && Boolean(process.env.SSLCOMMERZ_STORE_ID));
  // Honest result: we never claim a live verification we did not perform.
  const result = {
    provider,
    status: (configured ? "not_live_verified" : "not_configured") as "ok" | "not_configured" | "not_live_verified",
    detail: configured
      ? "Credentials are referenced but no live call was made, so the integration is not live-verified."
      : "No credentials are configured for this provider.",
  };
  await prisma.integrationConfig.updateMany({ where: { provider }, data: { lastTestedAt: new Date(), lastTestResult: result.status } });
  await auditLog({ actorId, action: "integration.test", entityType: "IntegrationConfig", entityId: record?.id ?? null, diff: { provider, status: result.status }, requestId });
  return result;
}

// ---------- Jobs ----------

export async function listJobs(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.jobExecution.findMany({ orderBy: { startedAt: "desc" }, take: limit, skip: offset }),
    prisma.jobExecution.count(),
  ]);
  return { rows, total };
}

export async function retryJob(name: string, actorId: string, requestId: string) {
  const result = await prisma.outboxEvent.updateMany({
    where: { type: name, status: "FAILED" },
    data: { status: "PENDING", nextAttemptAt: new Date(), attempts: 0 },
  });
  await auditLog({ actorId, action: "job.retry", entityType: "OutboxEvent", entityId: null, diff: { jobName: name, requeued: result.count }, requestId });
  return { jobName: name, requeued: result.count };
}

// ---------- Feature flags ----------

export async function listFeatureFlags() {
  return prisma.featureFlag.findMany({ orderBy: { key: "asc" } });
}

// ---------- Admin reads: role / staff detail, integration events/jobs/health (Bug H) ----------

export async function getRole(id: string) {
  const row = await prisma.role.findUnique({
    where: { id },
    include: {
      permissions: { include: { permission: { select: { id: true, key: true, domain: true, action: true } } } },
      _count: { select: { users: true } },
    },
  });
  if (!row) throw notFound("Role not found");
  return row;
}

export async function getStaff(id: string) {
  const row = await prisma.user.findUnique({
    where: { id },
    select: {
      ...safeStaffSelect,
      staffProfile: {
        select: {
          id: true,
          fullName: true,
          employeeCode: true,
          mfaRequired: true,
          warehouseScopes: { include: { warehouse: { select: { id: true, code: true, name: true } } } },
        },
      },
    },
  });
  if (!row || !row.staffProfile) throw notFound("Staff user not found");
  return row;
}

export async function getIntegration(provider: string) {
  const row = await prisma.integrationConfig.findUnique({ where: { provider } });
  if (!row) throw notFound("Integration not found");
  return row;
}

export async function listProviderEvents(
  filters: { provider?: string; status?: string },
  limit: number,
  offset: number,
) {
  const where: Prisma.ProviderEventWhereInput = {
    ...(filters.provider ? { provider: filters.provider } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.providerEvent.count({ where }),
    // Payloads can be large and may carry provider data — never return the
    // raw payload in a list; the detail is available via the webhook log.
    prisma.providerEvent.findMany({
      where,
      select: { id: true, provider: true, eventKey: true, payloadHash: true, status: true, verifiedAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

// Phase C: single job-execution read so the job detail page can offer Retry.
export async function getIntegrationJob(id: string) {
  const row = await prisma.jobExecution.findUnique({ where: { id } });
  if (!row) throw notFound("Job not found");
  return row;
}

export async function listIntegrationJobs(
  filters: { jobName?: string; status?: string },
  limit: number,
  offset: number,
) {
  const where: Prisma.JobExecutionWhereInput = {
    ...(filters.jobName ? { jobName: filters.jobName } : {}),
    ...(filters.status ? { status: filters.status as Prisma.JobExecutionWhereInput["status"] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.jobExecution.count({ where }),
    prisma.jobExecution.findMany({ where, orderBy: { startedAt: "desc" }, take: limit, skip: offset }),
  ]);
  return { rows, total };
}

/** Read-only integration health: per-provider config status + last test,
 * recent provider-event outcomes (24h) and the latest run of each job.
 * Never performs a live provider call. */
export async function getIntegrationsHealth() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [configs, events, jobs] = await Promise.all([
    prisma.integrationConfig.findMany({ orderBy: { provider: "asc" } }),
    prisma.providerEvent.findMany({
      where: { createdAt: { gte: since } },
      select: { provider: true, status: true },
    }),
    prisma.jobExecution.findMany({ orderBy: { startedAt: "desc" }, take: 25 }),
  ]);
  const eventsByProvider = new Map<string, { total: number; verified: number; rejected: number; pending: number }>();
  for (const e of events) {
    const agg = eventsByProvider.get(e.provider) ?? { total: 0, verified: 0, rejected: 0, pending: 0 };
    agg.total += 1;
    if (e.status === "VERIFIED" || e.status === "PROCESSED") agg.verified += 1;
    else if (e.status === "REJECTED") agg.rejected += 1;
    else agg.pending += 1;
    eventsByProvider.set(e.provider, agg);
  }
  const latestJobByName = new Map<string, (typeof jobs)[number]>();
  for (const j of jobs) {
    if (!latestJobByName.has(j.jobName)) latestJobByName.set(j.jobName, j);
  }
  return {
    providers: configs.map((c) => ({
      provider: c.provider,
      status: c.status,
      lastTestedAt: c.lastTestedAt,
      lastTestResult: c.lastTestResult,
      // secretReference is an env reference (e.g. "env:SSLCOMMERZ_STORE_ID"),
      // never a secret value — safe to show that a reference exists.
      hasSecretReference: Boolean(c.secretReference),
      events24h: eventsByProvider.get(c.provider) ?? { total: 0, verified: 0, rejected: 0, pending: 0 },
    })),
    latestJobs: [...latestJobByName.values()],
  };
}

export async function updateFeatureFlag(key: string, enabled: boolean, actorId: string, requestId: string) {
  const flag = await prisma.featureFlag.upsert({ where: { key }, update: { enabled }, create: { key, enabled } });
  await auditLog({ actorId, action: "feature_flag.update", entityType: "FeatureFlag", entityId: flag.id, diff: { key, enabled }, requestId });
  return flag;
}
