import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { conflict, notFound, randomToken, sha256, unprocessable } from "../../lib/http";
import { env } from "../../config/env";
import type { AddCartItemInput } from "./schemas";

export const GUEST_COOKIE = "sb_guest";

export function getGuestToken(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, string> | undefined;
  const value = cookies?.[GUEST_COOKIE];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function guestTokenHash(token: string): string {
  return sha256(token);
}

/** Cart with items + listing/variant/model, as returned by every cart endpoint. */
export const cartInclude = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      listing: {
        include: {
          variant: { include: { model: true } },
          condition: true,
        },
      },
    },
  },
} as const;

export type CartWithItems = Awaited<ReturnType<typeof getOrCreateCart>>;

/**
 * Logged-in: the user's ACTIVE cart. Guest: the cart keyed by the sb_guest
 * cookie (random token, stored only as its sha256 hash). A missing guest
 * cookie is minted here and set httpOnly on the response.
 */
export async function getOrCreateCart(req: Request, res: Response) {
  if (req.userId) {
    const existing = await prisma.cart.findFirst({
      where: { userId: req.userId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      include: cartInclude,
    });
    if (existing) return existing;
    return prisma.cart.create({ data: { userId: req.userId, status: "ACTIVE" }, include: cartInclude });
  }

  let token = getGuestToken(req);
  if (!token) {
    token = randomToken();
    res.cookie(GUEST_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }
  const hash = sha256(token);
  const existing = await prisma.cart.findUnique({ where: { guestTokenHash: hash }, include: cartInclude });
  if (existing && existing.status === "ACTIVE") return existing;
  if (existing) {
    // A converted/abandoned cart must never be resurrected for this guest.
    return prisma.cart.create({ data: { guestTokenHash: sha256(randomToken()), status: "ACTIVE" }, include: cartInclude });
  }
  return prisma.cart.create({ data: { guestTokenHash: hash, status: "ACTIVE" }, include: cartInclude });
}

/** Units of a quantity-tracked listing that are still free to sell. */
export async function availableQuantity(variantId: string): Promise<number> {
  const balances = await prisma.inventoryBalance.findMany({
    where: { batch: { variantId } },
    select: { onHand: true, reserved: true, allocated: true, unavailable: true },
  });
  return balances.reduce(
    (sum, b) => sum + Math.max(0, b.onHand - b.reserved - b.allocated - b.unavailable),
    0,
  );
}

/** 1 when the serialized listing's unit is still AVAILABLE, else 0. */
export async function availableSerialized(listingId: string): Promise<number> {
  const listing = await prisma.productListing.findUnique({
    where: { id: listingId },
    include: { unit: true },
  });
  if (!listing || !listing.unit) return 0;
  return listing.unit.status === "AVAILABLE" ? 1 : 0;
}

export function serializeCart(cart: CartWithItems) {
  const items = cart.items.map((item) => {
    const lineTotalMinor = item.listing.priceMinor * BigInt(item.quantity);
    return {
      id: item.id,
      listingId: item.listingId,
      quantity: item.quantity,
      unitPriceMinor: item.listing.priceMinor,
      lineTotalMinor,
      listing: {
        id: item.listing.id,
        slug: item.listing.slug,
        title: item.listing.title,
        status: item.listing.status,
        priceMinor: item.listing.priceMinor,
        compareAtMinor: item.listing.compareAtMinor,
        currency: item.listing.currency,
        variant: {
          id: item.listing.variant.id,
          sku: item.listing.variant.sku,
          name: item.listing.variant.name,
          trackingMode: item.listing.variant.trackingMode,
          model: { id: item.listing.variant.model.id, name: item.listing.variant.model.name, slug: item.listing.variant.model.slug },
        },
        condition: { code: item.listing.condition.code, label: item.listing.condition.label },
      },
    };
  });
  const subtotalMinor = items.reduce((sum, i) => sum + i.lineTotalMinor, 0n);
  return { id: cart.id, status: cart.status, itemCount: items.length, subtotalMinor, items };
}

export async function addCartItem(req: Request, res: Response, input: AddCartItemInput) {
  const cart = await getOrCreateCart(req, res);
  const listing = await prisma.productListing.findUnique({
    where: { id: input.listingId },
    include: { variant: true },
  });
  if (!listing) throw notFound("Listing not found");
  if (listing.status !== "PUBLISHED") throw unprocessable("Only a PUBLISHED listing can be added to the cart");
  const serialized = listing.variant.trackingMode === "SERIALIZED";
  if (serialized && input.quantity !== 1) {
    throw unprocessable("A serialized listing can only be added with quantity 1");
  }
  const existing = await prisma.cartItem.findUnique({
    where: { cartId_listingId: { cartId: cart.id, listingId: input.listingId } },
  });
  const wanted = serialized ? 1 : (existing?.quantity ?? 0) + input.quantity;
  const available = serialized ? await availableSerialized(input.listingId) : await availableQuantity(listing.variantId);
  if (wanted > available) {
    throw conflict(`Only ${available} unit(s) available for this listing`);
  }
  if (existing) {
    await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: wanted } });
  } else {
    await prisma.cartItem.create({ data: { cartId: cart.id, listingId: input.listingId, quantity: wanted } });
  }
  const fresh = await prisma.cart.findUniqueOrThrow({ where: { id: cart.id }, include: cartInclude });
  return serializeCart(fresh);
}

export async function updateCartItemQuantity(cartId: string, itemId: string, quantity: number) {
  const item = await prisma.cartItem.findUnique({
    where: { id: itemId },
    include: { listing: { include: { variant: true } } },
  });
  if (!item || item.cartId !== cartId) throw notFound("Cart item not found");
  const serialized = item.listing.variant.trackingMode === "SERIALIZED";
  if (serialized && quantity !== 1) {
    throw unprocessable("A serialized listing must stay at quantity 1");
  }
  if (!serialized) {
    const available = await availableQuantity(item.listing.variantId);
    if (quantity > available) throw conflict(`Only ${available} unit(s) available for this listing`);
  }
  await prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
  const fresh = await prisma.cart.findUniqueOrThrow({ where: { id: cartId }, include: cartInclude });
  return serializeCart(fresh);
}

export async function removeCartItem(cartId: string, itemId: string) {
  const item = await prisma.cartItem.findUnique({ where: { id: itemId } });
  if (!item || item.cartId !== cartId) throw notFound("Cart item not found");
  await prisma.cartItem.delete({ where: { id: item.id } });
  const fresh = await prisma.cart.findUniqueOrThrow({ where: { id: cartId }, include: cartInclude });
  return serializeCart(fresh);
}

/** On login: fold the guest cart into the user's ACTIVE cart, then retire the guest cart. */
export async function mergeGuestCart(req: Request, res: Response) {
  if (!req.userId) throw unprocessable("merge requires a logged-in user");
  const token = getGuestToken(req);
  const userCart = await getOrCreateCart(req, res);
  if (!token) return serializeCart(userCart);
  const guestCart = await prisma.cart.findUnique({
    where: { guestTokenHash: sha256(token) },
    include: cartInclude,
  });
  if (!guestCart || guestCart.status !== "ACTIVE" || guestCart.id === userCart.id) {
    return serializeCart(userCart);
  }
  for (const guestItem of guestCart.items) {
    const listing = guestItem.listing;
    const serialized = listing.variant.trackingMode === "SERIALIZED";
    const existing = await prisma.cartItem.findUnique({
      where: { cartId_listingId: { cartId: userCart.id, listingId: guestItem.listingId } },
    });
    const wanted = serialized ? 1 : (existing?.quantity ?? 0) + guestItem.quantity;
    const available = serialized
      ? await availableSerialized(guestItem.listingId)
      : await availableQuantity(listing.variantId);
    const qty = Math.min(wanted, Math.max(available, existing?.quantity ?? 0));
    if (qty <= 0) continue;
    if (existing) {
      await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: qty } });
    } else {
      await prisma.cartItem.create({
        data: { cartId: userCart.id, listingId: guestItem.listingId, quantity: qty },
      });
    }
  }
  await prisma.cartItem.deleteMany({ where: { cartId: guestCart.id } });
  await prisma.cart.update({ where: { id: guestCart.id }, data: { status: "ABANDONED" } });
  res.clearCookie(GUEST_COOKIE, { path: "/" });
  const fresh = await prisma.cart.findUniqueOrThrow({ where: { id: userCart.id }, include: cartInclude });
  return serializeCart(fresh);
}
