import { Router } from "express";
import { asyncHandler, pageMeta, pagination } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  addOwnTicketMessage,
  addWishlistItem,
  assignTicket,
  createCustomerNote,
  createTicket,
  createAddress,
  deleteAddress,
  getAdminTicket,
  getAddress,
  getCustomer,
  getOwnTicket,
  getProfile,
  getWishlist,
  listAddresses,
  listCustomerNotes,
  listCustomers,
  listNotifications,
  listOwnTickets,
  listPreferences,
  listTickets,
  markNotificationRead,
  removeWishlistItem,
  replyTicket,
  setTicketStatus,
  updateAddress,
  updateProfile,
  upsertPreference,
} from "./service";
import {
  addressPatchSchema,
  addressSchema,
  customerNoteSchema,
  preferenceSchema,
  profileSchema,
  ticketAssignSchema,
  ticketMessageSchema,
  ticketSchema,
  wishlistSchema,
} from "./schemas";

export const crmRouter = Router();

// ---------- Staff: customers ----------
crmRouter.get("/admin/customers", requireAuth, requirePermission("crm.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const search = typeof req.query.search === "string" && req.query.search.trim() ? req.query.search.trim() : undefined;
  const { rows, total } = await listCustomers(search, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

crmRouter.get("/admin/customers/:id", requireAuth, requirePermission("crm.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getCustomer(req.params.id as string) });
}));

crmRouter.post("/admin/customers/:id/notes", requireAuth, requirePermission("crm.create"), asyncHandler(async (req, res) => {
  const body = customerNoteSchema.parse(req.body);
  res.status(201).json({ data: await createCustomerNote(req.params.id as string, body, req.userId as string, req.requestId) });
}));

crmRouter.get("/admin/customers/:id/notes", requireAuth, requirePermission("crm.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listCustomerNotes(req.params.id as string, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

// ---------- Staff: tickets ----------
crmRouter.get("/admin/tickets", requireAuth, requirePermission("support.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const filters = {
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    priority: typeof req.query.priority === "string" ? req.query.priority : undefined,
    assigneeId: typeof req.query.assigneeId === "string" ? req.query.assigneeId : undefined,
  };
  const { rows, total } = await listTickets(filters, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

crmRouter.get("/admin/tickets/:id", requireAuth, requirePermission("support.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getAdminTicket(req.params.id as string) });
}));

crmRouter.post("/admin/tickets/:id/assign", requireAuth, requirePermission("support.update"), asyncHandler(async (req, res) => {
  const body = ticketAssignSchema.parse(req.body);
  res.json({ data: await assignTicket(req.params.id as string, body.assigneeId, req.userId as string, req.requestId) });
}));

crmRouter.post("/admin/tickets/:id/reply", requireAuth, requirePermission("support.update"), asyncHandler(async (req, res) => {
  const body = ticketMessageSchema.parse(req.body);
  res.status(201).json({ data: await replyTicket(req.params.id as string, body.body, req.userId as string, req.requestId) });
}));

crmRouter.post("/admin/tickets/:id/close", requireAuth, requirePermission("support.update"), asyncHandler(async (req, res) => {
  res.json({ data: await setTicketStatus(req.params.id as string, true, req.userId as string, req.requestId) });
}));

crmRouter.post("/admin/tickets/:id/reopen", requireAuth, requirePermission("support.update"), asyncHandler(async (req, res) => {
  res.json({ data: await setTicketStatus(req.params.id as string, false, req.userId as string, req.requestId) });
}));

// ---------- Account: tickets ----------
crmRouter.get("/account/tickets", requireAuth, asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listOwnTickets(req.userId as string, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

crmRouter.post("/account/tickets", requireAuth, asyncHandler(async (req, res) => {
  const body = ticketSchema.parse(req.body);
  res.status(201).json({ data: await createTicket(req.userId as string, body) });
}));

crmRouter.get("/account/tickets/:id", requireAuth, asyncHandler(async (req, res) => {
  res.json({ data: await getOwnTicket(req.userId as string, req.params.id as string) });
}));

crmRouter.post("/account/tickets/:id/messages", requireAuth, asyncHandler(async (req, res) => {
  const body = ticketMessageSchema.parse(req.body);
  res.status(201).json({ data: await addOwnTicketMessage(req.userId as string, req.params.id as string, body.body) });
}));

// ---------- Account: profile & addresses ----------
crmRouter.get("/account/profile", requireAuth, asyncHandler(async (req, res) => {
  res.json({ data: await getProfile(req.userId as string) });
}));

crmRouter.patch("/account/profile", requireAuth, asyncHandler(async (req, res) => {
  const body = profileSchema.parse(req.body);
  res.json({ data: await updateProfile(req.userId as string, body) });
}));

crmRouter.get("/account/addresses", requireAuth, asyncHandler(async (req, res) => {
  res.json({ data: await listAddresses(req.userId as string) });
}));

crmRouter.get("/account/addresses/:id", requireAuth, asyncHandler(async (req, res) => {
  res.json({ data: await getAddress(req.userId as string, req.params.id as string) });
}));

crmRouter.post("/account/addresses", requireAuth, asyncHandler(async (req, res) => {
  const body = addressSchema.parse(req.body);
  res.status(201).json({ data: await createAddress(req.userId as string, body) });
}));

crmRouter.patch("/account/addresses/:id", requireAuth, asyncHandler(async (req, res) => {
  const body = addressPatchSchema.parse(req.body);
  res.json({ data: await updateAddress(req.userId as string, req.params.id as string, body) });
}));

crmRouter.delete("/account/addresses/:id", requireAuth, asyncHandler(async (req, res) => {
  await deleteAddress(req.userId as string, req.params.id as string);
  res.json({ data: { deleted: true } });
}));

// ---------- Account: wishlist ----------
crmRouter.get("/account/wishlist", requireAuth, asyncHandler(async (req, res) => {
  res.json({ data: await getWishlist(req.userId as string) });
}));

crmRouter.post("/account/wishlist", requireAuth, asyncHandler(async (req, res) => {
  const body = wishlistSchema.parse(req.body);
  res.status(201).json({ data: await addWishlistItem(req.userId as string, body.listingId) });
}));

crmRouter.delete("/account/wishlist/:listingId", requireAuth, asyncHandler(async (req, res) => {
  await removeWishlistItem(req.userId as string, req.params.listingId as string);
  res.json({ data: { deleted: true } });
}));

// ---------- Account: notifications & preferences ----------
crmRouter.get("/account/notifications", requireAuth, asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listNotifications(req.userId as string, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

crmRouter.post("/account/notifications/:id/read", requireAuth, asyncHandler(async (req, res) => {
  res.json({ data: await markNotificationRead(req.userId as string, req.params.id as string) });
}));

crmRouter.get("/account/preferences", requireAuth, asyncHandler(async (req, res) => {
  res.json({ data: await listPreferences(req.userId as string) });
}));

crmRouter.patch("/account/preferences", requireAuth, asyncHandler(async (req, res) => {
  const body = preferenceSchema.parse(req.body);
  res.json({ data: await upsertPreference(req.userId as string, body) });
}));
