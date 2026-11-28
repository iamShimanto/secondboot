import { Router } from "express";
import { asyncHandler, pageMeta, pagination } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  createRole,
  createShippingRate,
  createShippingZone,
  createStaff,
  getIntegration,
  getIntegrationJob,
  getIntegrationsHealth,
  getRole,
  getStaff,
  listAuditLogs,
  listFeatureFlags,
  listIntegrations,
  listJobs,
  listPermissionRegistry,
  listProviderEvents,
  listIntegrationJobs,
  listRoles,
  listSettings,
  listShippingRates,
  listShippingZones,
  listStaff,
  replaceRolePermissions,
  replaceStaffRoles,
  retryJob,
  revokeStaffSessions,
  testIntegration,
  updateFeatureFlag,
  updateIntegration,
  updateSetting,
  updateStaff,
} from "./service";
import {
  featureFlagSchema,
  integrationPatchSchema,
  roleCreateSchema,
  rolePermissionsSchema,
  settingSchema,
  shippingRateSchema,
  shippingZoneSchema,
  staffCreateSchema,
  staffPatchSchema,
  staffRolesSchema,
} from "./schemas";

export const adminRouter = Router();

// ---------- Staff ----------
adminRouter.get("/admin/staff", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listStaff(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

adminRouter.post("/admin/staff", requireAuth, requirePermission("admin.staff"), asyncHandler(async (req, res) => {
  const body = staffCreateSchema.parse(req.body);
  res.status(201).json({ data: await createStaff(body, req.userId as string, req.requestId) });
}));

adminRouter.get("/admin/staff/:id", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getStaff(req.params.id as string) });
}));

// Staff edit form: PATCH /admin/staff/:id (name/email). The form used to
// 404 — only PATCH /:id/roles existed. Roles stay on that route.
adminRouter.patch("/admin/staff/:id", requireAuth, requirePermission("admin.staff"), asyncHandler(async (req, res) => {
  const body = staffPatchSchema.parse(req.body);
  res.json({ data: await updateStaff(req.params.id as string, body, req.userId as string, req.requestId) });
}));

adminRouter.patch("/admin/staff/:id/roles", requireAuth, requirePermission("admin.roles"), asyncHandler(async (req, res) => {
  const body = staffRolesSchema.parse(req.body);
  res.json({ data: await replaceStaffRoles(req.params.id as string, body.roleNames, req.userId as string, req.requestId) });
}));

adminRouter.post("/admin/staff/:id/revoke-sessions", requireAuth, requirePermission("admin.staff"), asyncHandler(async (req, res) => {
  res.json({ data: await revokeStaffSessions(req.params.id as string, req.userId as string, req.requestId) });
}));

// ---------- Roles & permissions ----------
adminRouter.get("/admin/roles", requireAuth, requirePermission("admin.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listRoles() });
}));

adminRouter.get("/admin/roles/:id", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getRole(req.params.id as string) });
}));

adminRouter.post("/admin/roles", requireAuth, requirePermission("admin.roles"), asyncHandler(async (req, res) => {
  const body = roleCreateSchema.parse(req.body);
  res.status(201).json({ data: await createRole(body, req.userId as string, req.requestId) });
}));

adminRouter.patch("/admin/roles/:id/permissions", requireAuth, requirePermission("admin.roles"), asyncHandler(async (req, res) => {
  const body = rolePermissionsSchema.parse(req.body);
  res.json({ data: await replaceRolePermissions(req.params.id as string, body.permissionKeys, req.userId as string, req.requestId) });
}));

adminRouter.get("/admin/permissions", requireAuth, requirePermission("admin.read"), asyncHandler(async (_req, res) => {
  res.json({ data: listPermissionRegistry() });
}));

// ---------- Audit logs ----------
adminRouter.get("/admin/audit-logs", requireAuth, requirePermission("admin.audit"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const filters = {
    actorId: typeof req.query.actorId === "string" ? req.query.actorId : undefined,
    entityType: typeof req.query.entityType === "string" ? req.query.entityType : undefined,
    action: typeof req.query.action === "string" ? req.query.action : undefined,
  };
  const { rows, total } = await listAuditLogs(filters, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

// ---------- Settings ----------
adminRouter.get("/admin/settings", requireAuth, requirePermission("admin.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listSettings() });
}));

adminRouter.patch("/admin/settings", requireAuth, requirePermission("admin.settings"), asyncHandler(async (req, res) => {
  const body = settingSchema.parse(req.body);
  res.json({ data: await updateSetting(body.key, body.value, req.userId as string, req.requestId) });
}));

// ---------- Shipping zones ----------
adminRouter.get("/admin/shipping-zones", requireAuth, requirePermission("admin.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listShippingZones() });
}));

adminRouter.post("/admin/shipping-zones", requireAuth, requirePermission("admin.settings"), asyncHandler(async (req, res) => {
  const body = shippingZoneSchema.parse(req.body);
  res.status(201).json({ data: await createShippingZone(body, req.userId as string, req.requestId) });
}));

adminRouter.get("/admin/shipping-zones/:id/rates", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  res.json({ data: await listShippingRates(req.params.id as string) });
}));

adminRouter.post("/admin/shipping-zones/:id/rates", requireAuth, requirePermission("admin.settings"), asyncHandler(async (req, res) => {
  const body = shippingRateSchema.parse(req.body);
  res.status(201).json({ data: await createShippingRate(req.params.id as string, body, req.userId as string, req.requestId) });
}));

// ---------- Integrations ----------
// Literal sub-paths first: GET /admin/integrations/:provider would otherwise
// swallow "events", "jobs" and "health" as a provider name.
adminRouter.get("/admin/integrations", requireAuth, requirePermission("admin.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listIntegrations() });
}));

adminRouter.get("/admin/integrations/events", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listProviderEvents(
    {
      provider: typeof req.query.provider === "string" ? req.query.provider : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
    },
    limit,
    offset,
  );
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

adminRouter.get("/admin/integrations/jobs", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listIntegrationJobs(
    {
      jobName: typeof req.query.jobName === "string" ? req.query.jobName : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
    },
    limit,
    offset,
  );
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

// Phase C: single job-execution read for the job detail page (Retry button).
adminRouter.get("/admin/integrations/jobs/:id", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getIntegrationJob(req.params.id as string) });
}));

adminRouter.get("/admin/integrations/health", requireAuth, requirePermission("admin.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await getIntegrationsHealth() });
}));

adminRouter.get("/admin/integrations/:provider", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getIntegration(req.params.provider as string) });
}));

adminRouter.patch("/admin/integrations/:provider", requireAuth, requirePermission("admin.integrations"), asyncHandler(async (req, res) => {
  const body = integrationPatchSchema.parse(req.body);
  res.json({ data: await updateIntegration(req.params.provider as string, body, req.userId as string, req.requestId) });
}));

adminRouter.post("/admin/integrations/:provider/test", requireAuth, requirePermission("admin.integrations"), asyncHandler(async (req, res) => {
  res.json({ data: await testIntegration(req.params.provider as string, req.userId as string, req.requestId) });
}));

// ---------- Jobs ----------
adminRouter.get("/admin/jobs", requireAuth, requirePermission("admin.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listJobs(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

adminRouter.post("/admin/jobs/:name/retry", requireAuth, requirePermission("admin.jobs"), asyncHandler(async (req, res) => {
  res.json({ data: await retryJob(req.params.name as string, req.userId as string, req.requestId) });
}));

// ---------- Feature flags ----------
adminRouter.get("/admin/feature-flags", requireAuth, requirePermission("admin.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listFeatureFlags() });
}));

adminRouter.patch("/admin/feature-flags/:key", requireAuth, requirePermission("admin.settings"), asyncHandler(async (req, res) => {
  const body = featureFlagSchema.parse(req.body);
  res.json({ data: await updateFeatureFlag(req.params.key as string, body.enabled, req.userId as string, req.requestId) });
}));
