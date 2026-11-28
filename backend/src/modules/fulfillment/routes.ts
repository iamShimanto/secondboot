import { Router } from "express";
import { asyncHandler, badRequest } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  createCodSettlementSchema,
  createShipmentSchema,
  packShipmentSchema,
  reconcileCodSettlementSchema,
  shipmentExceptionSchema,
} from "./schemas";
import {
  collectCod,
  createCodSettlement,
  getCodCollection,
  getCodSettlement,
  createShipment,
  deliverShipment,
  dispatchShipment,
  getShipment,
  handleCourierWebhook,
  listCodCollections,
  listCodSettlements,
  listShipments,
  packShipment,
  pickShipment,
  reconcileCodSettlement,
  shipmentException,
} from "./service";

export const fulfillmentRouter = Router();

fulfillmentRouter.post(
  "/admin/shipments",
  requireAuth,
  requirePermission("fulfillment.create"),
  asyncHandler(async (req, res) => {
    const input = createShipmentSchema.parse(req.body);
    const shipment = await createShipment(req, input);
    res.status(201).json({ data: shipment });
  }),
);

fulfillmentRouter.get(
  "/admin/shipments",
  requireAuth,
  requirePermission("fulfillment.read"),
  asyncHandler(async (req, res) => {
    const result = await listShipments(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

fulfillmentRouter.get(
  "/admin/shipments/:id",
  requireAuth,
  requirePermission("fulfillment.read"),
  asyncHandler(async (req, res) => {
    const shipment = await getShipment(req.params.id as string);
    res.json({ data: shipment });
  }),
);

fulfillmentRouter.post(
  "/admin/shipments/:id/pick",
  requireAuth,
  requirePermission("fulfillment.update"),
  asyncHandler(async (req, res) => {
    const shipment = await pickShipment(req, req.params.id as string);
    res.json({ data: shipment });
  }),
);

fulfillmentRouter.post(
  "/admin/shipments/:id/pack",
  requireAuth,
  requirePermission("fulfillment.update"),
  asyncHandler(async (req, res) => {
    const input = packShipmentSchema.parse(req.body ?? {});
    const shipment = await packShipment(req, req.params.id as string, input);
    res.json({ data: shipment });
  }),
);

fulfillmentRouter.post(
  "/admin/shipments/:id/dispatch",
  requireAuth,
  requirePermission("fulfillment.dispatch"),
  asyncHandler(async (req, res) => {
    const shipment = await dispatchShipment(req, req.params.id as string);
    res.json({ data: shipment });
  }),
);

fulfillmentRouter.post(
  "/admin/shipments/:id/delivered",
  requireAuth,
  requirePermission("fulfillment.update"),
  asyncHandler(async (req, res) => {
    const shipment = await deliverShipment(req, req.params.id as string);
    res.json({ data: shipment });
  }),
);

fulfillmentRouter.post(
  "/admin/shipments/:id/exception",
  requireAuth,
  requirePermission("fulfillment.update"),
  asyncHandler(async (req, res) => {
    const input = shipmentExceptionSchema.parse(req.body);
    const shipment = await shipmentException(req, req.params.id as string, input);
    res.json({ data: shipment });
  }),
);

// Courier webhook: no auth. Dedupe + status mapping live in the service.
fulfillmentRouter.post(
  "/webhooks/couriers/:provider",
  asyncHandler(async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw badRequest("Webhook body must be a JSON object");
    }
    const result = await handleCourierWebhook(req.params.provider as string, body);
    res.json({ data: result });
  }),
);

fulfillmentRouter.get(
  "/admin/cod-collections",
  requireAuth,
  requirePermission("fulfillment.cod"),
  asyncHandler(async (req, res) => {
    const result = await listCodCollections(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

fulfillmentRouter.get(
  "/admin/cod-collections/:id",
  requireAuth,
  requirePermission("fulfillment.cod"),
  asyncHandler(async (req, res) => {
    res.json({ data: await getCodCollection(req.params.id as string) });
  }),
);

fulfillmentRouter.post(
  "/admin/cod-collections/:id/collect",
  requireAuth,
  requirePermission("fulfillment.cod"),
  asyncHandler(async (req, res) => {
    const collection = await collectCod(req, req.params.id as string);
    res.json({ data: collection });
  }),
);

fulfillmentRouter.post(
  "/admin/cod-settlements",
  requireAuth,
  requirePermission("fulfillment.cod"),
  asyncHandler(async (req, res) => {
    const input = createCodSettlementSchema.parse(req.body);
    const settlement = await createCodSettlement(input);
    res.status(201).json({ data: settlement });
  }),
);

fulfillmentRouter.get(
  "/admin/cod-settlements",
  requireAuth,
  requirePermission("fulfillment.cod"),
  asyncHandler(async (req, res) => {
    const result = await listCodSettlements(req);
    res.json({ data: result.data, meta: result.meta });
  }),
);

fulfillmentRouter.get(
  "/admin/cod-settlements/:id",
  requireAuth,
  requirePermission("fulfillment.cod"),
  asyncHandler(async (req, res) => {
    res.json({ data: await getCodSettlement(req.params.id as string) });
  }),
);

fulfillmentRouter.post(
  "/admin/cod-settlements/:id/reconcile",
  requireAuth,
  requirePermission("fulfillment.cod"),
  asyncHandler(async (req, res) => {
    const input = reconcileCodSettlementSchema.parse(req.body ?? {});
    const settlement = await reconcileCodSettlement(req, req.params.id as string, input);
    res.json({ data: settlement });
  }),
);
