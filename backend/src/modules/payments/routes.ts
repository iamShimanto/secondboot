import { Router } from "express";
import { asyncHandler, badRequest } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  approveRefundSchema,
  createRefundSchema,
  reconcilePaymentSchema,
  rejectRefundSchema,
} from "./schemas";
import {
  approveRefund,
  createRefund,
  getAdminPayment,
  getAdminRefund,
  handlePaymentWebhook,
  listAdminPayments,
  listAdminRefunds,
  reconcilePayment,
  rejectRefund,
} from "./service";

export const paymentsRouter = Router();

// Provider webhook: no auth, no CSRF. Dedupe + verification live in the service.
paymentsRouter.post(
  "/webhooks/payments/:provider",
  asyncHandler(async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw badRequest("Webhook body must be a JSON object");
    }
    const result = await handlePaymentWebhook(req.params.provider as string, body);
    res.json({ data: result });
  }),
);

paymentsRouter.get(
  "/admin/payments",
  requireAuth,
  requirePermission("payments.read"),
  asyncHandler(async (req, res) => {
    const result = await listAdminPayments(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

paymentsRouter.get(
  "/admin/payments/:id",
  requireAuth,
  requirePermission("payments.read"),
  asyncHandler(async (req, res) => {
    const payment = await getAdminPayment(req.params.id as string);
    res.json({ data: payment });
  }),
);

paymentsRouter.post(
  "/admin/payments/:id/reconcile",
  requireAuth,
  requirePermission("payments.reconcile"),
  asyncHandler(async (req, res) => {
    const input = reconcilePaymentSchema.parse(req.body ?? {});
    const reconciliation = await reconcilePayment(req, req.params.id as string, input.reason);
    res.json({ data: reconciliation });
  }),
);

paymentsRouter.post(
  "/admin/refunds",
  requireAuth,
  requirePermission("payments.refund"),
  asyncHandler(async (req, res) => {
    const input = createRefundSchema.parse(req.body);
    const refund = await createRefund(input);
    res.status(201).json({ data: refund });
  }),
);

paymentsRouter.get(
  "/admin/refunds",
  requireAuth,
  requirePermission("payments.read"),
  asyncHandler(async (req, res) => {
    const result = await listAdminRefunds(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

paymentsRouter.get(
  "/admin/refunds/:id",
  requireAuth,
  requirePermission("payments.read"),
  asyncHandler(async (req, res) => {
    const refund = await getAdminRefund(req.params.id as string);
    res.json({ data: refund });
  }),
);

paymentsRouter.post(
  "/admin/refunds/:id/approve",
  requireAuth,
  requirePermission("finance.approve"),
  asyncHandler(async (req, res) => {
    const input = approveRefundSchema.parse(req.body ?? {});
    const result = await approveRefund(req, req.params.id as string, input);
    res.json({ data: result });
  }),
);

paymentsRouter.post(
  "/admin/refunds/:id/reject",
  requireAuth,
  requirePermission("payments.refund"),
  asyncHandler(async (req, res) => {
    const input = rejectRefundSchema.parse(req.body ?? {});
    const refund = await rejectRefund(req, req.params.id as string, input);
    res.json({ data: refund });
  }),
);
