import { Router } from "express";
import { asyncHandler } from "../../lib/http";
import { createOrderSchema, quoteSchema } from "./schemas";
import { createOrderAtomic, createQuoteForRequest } from "./service";

export const checkoutRouter = Router();

checkoutRouter.post(
  "/checkout/quote",
  asyncHandler(async (req, res) => {
    const input = quoteSchema.parse(req.body);
    const quote = await createQuoteForRequest(input);
    res.status(201).json({ data: quote });
  }),
);

checkoutRouter.post(
  "/checkout/orders",
  asyncHandler(async (req, res) => {
    const input = createOrderSchema.parse(req.body);
    const { replayed, response } = await createOrderAtomic(req, input);
    res.status(replayed ? 200 : 201).json({ data: response });
  }),
);
