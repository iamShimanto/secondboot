import { Router } from "express";
import { asyncHandler, badRequest } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import { cancelOrderSchema, orderStatusSchema, paymentAttemptSchema } from "./schemas";
import {
  cancelOrder,
  confirmOrder,
  createOrderPaymentAttempt,
  getAdminOrder,
  listAdminOrders,
  listOwnOrders,
  loadOrderForCaller,
  setOrderStatus,
  trackGuestOrder,
} from "./service";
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
  "/account/orders/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await loadOrderForCaller(req, req.params.id as string);
    res.json({ data: serializeOrder(order) });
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
