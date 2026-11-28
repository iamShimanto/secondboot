import { Router } from "express";
import { asyncHandler } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  completeJobSchema,
  createReturnSchema,
  createWarrantyClaimSchema,
  createWarrantyPolicySchema,
  diagnoseJobSchema,
  inspectReturnSchema,
  rejectReturnSchema,
  resolveClaimSchema,
  resolveReturnSchema,
  warrantyPolicyVersionSchema,
} from "./schemas";
import {
  approveClaim,
  approveReturn,
  closeReturn,
  completeServiceJob,
  createReturnRequest,
  createWarrantyClaim,
  createWarrantyPolicy,
  createWarrantyPolicyVersion,
  diagnoseServiceJob,
  getAdminReturn,
  getAdminWarrantyClaim,
  getServiceJob,
  getOwnReturn,
  inspectReturn,
  listAdminReturns,
  listAdminWarrantyClaims,
  listOwnReturns,
  listOwnWarrantyClaims,
  listWarrantyPolicies,
  pickupReturn,
  receiveReturn,
  rejectClaim,
  rejectReturn,
  resolveClaim,
  resolveReturn,
  reviewClaim,
  reviewReturn,
} from "./service";

export const afterSalesRouter = Router();

// Customer: returns.
afterSalesRouter.post(
  "/account/returns",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = createReturnSchema.parse(req.body);
    const ret = await createReturnRequest(req, input);
    res.status(201).json({ data: ret });
  }),
);

afterSalesRouter.get(
  "/account/returns",
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await listOwnReturns(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

afterSalesRouter.get(
  "/account/returns/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ret = await getOwnReturn(req, req.params.id as string);
    res.json({ data: ret });
  }),
);

// Customer: warranty claims.
afterSalesRouter.post(
  "/account/warranty-claims",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = createWarrantyClaimSchema.parse(req.body);
    const claim = await createWarrantyClaim(req, input);
    res.status(201).json({ data: claim });
  }),
);

afterSalesRouter.get(
  "/account/warranty-claims",
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await listOwnWarrantyClaims(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

// Admin: returns.
afterSalesRouter.get(
  "/admin/returns",
  requireAuth,
  requirePermission("aftersales.read"),
  asyncHandler(async (req, res) => {
    const result = await listAdminReturns(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

afterSalesRouter.get(
  "/admin/returns/:id",
  requireAuth,
  requirePermission("aftersales.read"),
  asyncHandler(async (req, res) => {
    const ret = await getAdminReturn(req.params.id as string);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/review",
  requireAuth,
  requirePermission("aftersales.approve"),
  asyncHandler(async (req, res) => {
    const ret = await reviewReturn(req, req.params.id as string);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/approve",
  requireAuth,
  requirePermission("aftersales.approve"),
  asyncHandler(async (req, res) => {
    const ret = await approveReturn(req, req.params.id as string);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/reject",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const input = rejectReturnSchema.parse(req.body);
    const ret = await rejectReturn(req, req.params.id as string, input);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/pickup",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const ret = await pickupReturn(req, req.params.id as string);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/receive",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const ret = await receiveReturn(req, req.params.id as string);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/inspect",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const input = inspectReturnSchema.parse(req.body);
    const ret = await inspectReturn(req, req.params.id as string, input);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/resolve",
  requireAuth,
  requirePermission("aftersales.approve"),
  asyncHandler(async (req, res) => {
    const input = resolveReturnSchema.parse(req.body);
    const ret = await resolveReturn(req, req.params.id as string, input);
    res.json({ data: ret });
  }),
);

afterSalesRouter.post(
  "/admin/returns/:id/close",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const ret = await closeReturn(req, req.params.id as string);
    res.json({ data: ret });
  }),
);

// Admin: warranty claims.
afterSalesRouter.get(
  "/admin/warranty-claims",
  requireAuth,
  requirePermission("aftersales.read"),
  asyncHandler(async (req, res) => {
    const result = await listAdminWarrantyClaims(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

afterSalesRouter.get(
  "/admin/warranty-claims/:id",
  requireAuth,
  requirePermission("aftersales.read"),
  asyncHandler(async (req, res) => {
    const claim = await getAdminWarrantyClaim(req.params.id as string);
    res.json({ data: claim });
  }),
);

afterSalesRouter.post(
  "/admin/warranty-claims/:id/review",
  requireAuth,
  requirePermission("aftersales.approve"),
  asyncHandler(async (req, res) => {
    const claim = await reviewClaim(req, req.params.id as string);
    res.json({ data: claim });
  }),
);

afterSalesRouter.post(
  "/admin/warranty-claims/:id/approve",
  requireAuth,
  requirePermission("aftersales.approve"),
  asyncHandler(async (req, res) => {
    const claim = await approveClaim(req, req.params.id as string);
    res.json({ data: claim });
  }),
);

afterSalesRouter.post(
  "/admin/warranty-claims/:id/reject",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const input = rejectReturnSchema.parse(req.body);
    const claim = await rejectClaim(req, req.params.id as string, input);
    res.json({ data: claim });
  }),
);

afterSalesRouter.post(
  "/admin/warranty-claims/:id/resolve",
  requireAuth,
  requirePermission("aftersales.approve"),
  asyncHandler(async (req, res) => {
    const input = resolveClaimSchema.parse(req.body);
    const claim = await resolveClaim(req, req.params.id as string, input);
    res.json({ data: claim });
  }),
);

// Admin: warranty policies + service jobs.
afterSalesRouter.get(
  "/admin/warranty-policies",
  requireAuth,
  requirePermission("aftersales.read"),
  asyncHandler(async (req, res) => {
    const result = await listWarrantyPolicies(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

afterSalesRouter.post(
  "/admin/warranty-policies",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const input = createWarrantyPolicySchema.parse(req.body);
    const policy = await createWarrantyPolicy(input);
    res.status(201).json({ data: policy });
  }),
);

afterSalesRouter.post(
  "/admin/warranty-policies/:id/versions",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const input = warrantyPolicyVersionSchema.parse(req.body);
    const version = await createWarrantyPolicyVersion(req.params.id as string, input);
    res.status(201).json({ data: version });
  }),
);

afterSalesRouter.get(
  "/admin/service-jobs/:id",
  requireAuth,
  requirePermission("aftersales.read"),
  asyncHandler(async (req, res) => {
    const job = await getServiceJob(req.params.id as string);
    res.json({ data: job });
  }),
);

afterSalesRouter.post(
  "/admin/service-jobs/:id/diagnose",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const input = diagnoseJobSchema.parse(req.body);
    const job = await diagnoseServiceJob(req, req.params.id as string, input);
    res.json({ data: job });
  }),
);

afterSalesRouter.post(
  "/admin/service-jobs/:id/complete",
  requireAuth,
  requirePermission("aftersales.update"),
  asyncHandler(async (req, res) => {
    const input = completeJobSchema.parse(req.body ?? {});
    const job = await completeServiceJob(req, req.params.id as string, input);
    res.json({ data: job });
  }),
);
