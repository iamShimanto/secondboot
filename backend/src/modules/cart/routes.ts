import { Router } from "express";
import { asyncHandler, badRequest } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import { addCartItemSchema, updateCartItemSchema } from "./schemas";
import { addCartItem, getOrCreateCart, mergeGuestCart, removeCartItem, serializeCart, updateCartItemQuantity } from "./service";

export const cartRouter = Router();

cartRouter.get(
  "/cart",
  asyncHandler(async (req, res) => {
    const cart = await getOrCreateCart(req, res);
    res.json({ data: serializeCart(cart) });
  }),
);

cartRouter.post(
  "/cart/items",
  asyncHandler(async (req, res) => {
    const input = addCartItemSchema.parse(req.body);
    const cart = await addCartItem(req, res, input);
    res.status(201).json({ data: cart });
  }),
);

cartRouter.patch(
  "/cart/items/:id",
  asyncHandler(async (req, res) => {
    const input = updateCartItemSchema.parse(req.body);
    const cart = await getOrCreateCart(req, res);
    const updated = await updateCartItemQuantity(cart.id, req.params.id as string, input.quantity);
    res.json({ data: updated });
  }),
);

cartRouter.delete(
  "/cart/items/:id",
  asyncHandler(async (req, res) => {
    const cart = await getOrCreateCart(req, res);
    const updated = await removeCartItem(cart.id, req.params.id as string);
    res.json({ data: updated });
  }),
);

cartRouter.post(
  "/cart/merge",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.userId) throw badRequest("Login required to merge a cart");
    const cart = await mergeGuestCart(req, res);
    res.json({ data: cart });
  }),
);
