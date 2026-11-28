import { Router } from "express";
import { asyncHandler, badRequest } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import { cancelOrderSchema, customerCancelOrderSchema, orderStatusSchema, paymentAttemptSchema } from "./schemas";
import {
  cancelOrder,
  cancelOwnOrder,
  confirmOrder,
  createOrderPaymentAttempt,
  getAccountOrderInvoice,
  getAccountOrderTracking,
  getAdminOrder,
  getOwnRefund,
  listAdminOrders,
  listOrderCancellations,
  listOrderQueue,
  listOwnOrders,
  listOwnRefunds,
  loadOrderForCaller,
  setOrderStatus,
  trackGuestOrder,
} from "./service";
import { listUserSessions } from "../auth/service";
import { serializeOrder } from "../checkout/service";

export const ordersRouter = Router();

// Customer: own orders.
ordersRouter.get(
  "/account/orders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await listOwnOrders(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

ordersRouter.get(
  "/account/orders/:id/invoice",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: await getAccountOrderInvoice(req, req.params.id as string) });
  }),
);

ordersRouter.get(
  "/account/orders/:id/tracking",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: await getAccountOrderTracking(req, req.params.id as string) });
  }),
);

ordersRouter.get(
  "/account/refunds",
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await listOwnRefunds(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

ordersRouter.get(
  "/account/refunds/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: await getOwnRefund(req, req.params.id as string) });
  }),
);

// Own sessions: alias of GET /auth/sessions (same handler, same shape).
// The account page calls /account/sessions; /auth/sessions stays canonical.
ordersRouter.get(
  "/account/sessions",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: await listUserSessions(req.userId as string, req.sessionId) });
  }),
);

ordersRouter.get(
  "/account/orders/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await loadOrderForCaller(req, req.params.id as string);
    res.json({ data: serializeOrder(order) });
  }),
);

// Customer cancel: the account cancel form posts { orderId, reason } to
// this literal path (the form only knows the order id the customer typed),
// and the RESTful /account/orders/:id/cancel shape is supported too.
// Both are owner-only (stranger's order → 404). Registered before the
// admin routes; the literal "cancel" segment must not be swallowed by :id.
ordersRouter.post(
  "/account/orders/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = customerCancelOrderSchema.parse(req.body);
    const order = await cancelOwnOrder(req, input.orderId, input);
    res.json({ data: order });
  }),
);

ordersRouter.post(
  "/account/orders/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = cancelOrderSchema.parse(req.body ?? {});
    const order = await cancelOwnOrder(req, req.params.id as string, input);
    res.json({ data: order });
  }),
);

// Guest tracking: number + tracking token, no enumeration (wrong pair = 404).
ordersRouter.get(
  "/orders/guest/track",
  asyncHandler(async (req, res) => {
    const number = req.query.number;
    const token = req.query.token;
    if (typeof number !== "string" || typeof token !== "string") {
      throw badRequest("number and token query parameters are required");
    }
    const order = await trackGuestOrder(number, token);
    res.json({ data: order });
  }),
);

ordersRouter.post(
  "/orders/:id/payment-attempts",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = paymentAttemptSchema.parse(req.body);
    const attempt = await createOrderPaymentAttempt(req, req.params.id as string, input);
    res.status(201).json({ data: attempt });
  }),
);

// Admin.
// Literal sub-paths BEFORE /:id: Express matches in registration order and
// GET /admin/orders/:id used to swallow "cancellations"/"queue", which then
// 500'd inside Prisma (malformed UUID). Regression-tested (Bug H §2).
ordersRouter.get(
  "/admin/orders/cancellations",
  requireAuth,
  requirePermission("orders.read"),
  asyncHandler(async (req, res) => {
    const result = await listOrderCancellations(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

ordersRouter.get(
  "/admin/orders/queue",
  requireAuth,
  requirePermission("orders.read"),
  asyncHandler(async (req, res) => {
    const result = await listOrderQueue(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

ordersRouter.get(
  "/admin/orders",
  requireAuth,
  requirePermission("orders.read"),
  asyncHandler(async (req, res) => {
    const result = await listAdminOrders(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

ordersRouter.get(
  "/admin/orders/:id",
  requireAuth,
  requirePermission("orders.read"),
  asyncHandler(async (req, res) => {
    const order = await getAdminOrder(req.params.id as string);
    res.json({ data: order });
  }),
);

ordersRouter.post(
  "/admin/orders/:id/confirm",
  requireAuth,
  requirePermission("orders.confirm"),
  asyncHandler(async (req, res) => {
    const order = await confirmOrder(req, req.params.id as string);
    res.json({ data: order });
  }),
);

ordersRouter.post(
  "/admin/orders/:id/cancel",
  requireAuth,
  requirePermission("orders.cancel"),
  asyncHandler(async (req, res) => {
    const input = cancelOrderSchema.parse(req.body ?? {});
    const order = await cancelOrder(req, req.params.id as string, input);
    res.json({ data: order });
  }),
);

ordersRouter.post(
  "/admin/orders/:id/status",
  requireAuth,
  requirePermission("orders.update"),
  asyncHandler(async (req, res) => {
    const input = orderStatusSchema.parse(req.body);
    const order = await setOrderStatus(req, req.params.id as string, input);
    res.json({ data: order });
  }),
);
