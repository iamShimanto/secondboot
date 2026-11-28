import { prisma } from "../../lib/prisma";
import { conflict, forbidden, notFound, unprocessable } from "../../lib/http";
import { auditLog } from "../../lib/audit";
import { normalizePhone } from "../../lib/phone";
import type { AddressInput, AddressPatchInput, CustomerNoteInput, PreferenceInput, ProfileInput, TicketInput } from "./schemas";

const safeUserSelect = {
  id: true,
  email: true,
  phone: true,
  phoneNormalized: true,
  status: true,
  verifiedAt: true,
  createdAt: true,
  customerProfile: { select: { fullName: true, dateOfBirth: true } },
  roles: { select: { role: { select: { id: true, name: true } } } },
} as const;

// ---------- Customers (staff) ----------

export async function listCustomers(search: string | undefined, limit: number, offset: number) {
  const where = search
    ? {
        OR: [
          { emailNormalized: { contains: search.toLowerCase() } },
          { phoneNormalized: { contains: search.replace(/[\s\-()]/g, "") } },
        ],
      }
    : {};
  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, select: safeUserSelect, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.user.count({ where }),
  ]);
  return { rows, total };
}

export async function getCustomer(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      ...safeUserSelect,
      addresses: { orderBy: { createdAt: "desc" } },
      orders: { select: { id: true, number: true, status: true, paymentStatus: true, totalMinor: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 20 },
      _count: { select: { orders: true, tickets: true } },
    },
  });
  if (!user) throw notFound("Customer not found");
  const [notes, tickets] = await Promise.all([
    prisma.customerNote.findMany({ where: { customerId: id }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.ticket.findMany({ where: { customerId: id }, select: { id: true, subject: true, status: true, priority: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return { ...user, notes, tickets };
}

export async function createCustomerNote(customerId: string, input: CustomerNoteInput, actorId: string, requestId: string) {
  const customer = await prisma.user.findUnique({ where: { id: customerId }, select: { id: true } });
  if (!customer) throw notFound("Customer not found");
  const note = await prisma.customerNote.create({ data: { customerId, authorId: actorId, body: input.body } });
  await auditLog({ actorId, action: "customer_note.create", entityType: "CustomerNote", entityId: note.id, diff: { customerId }, requestId });
  return note;
}

export async function listCustomerNotes(customerId: string, limit: number, offset: number) {
  const customer = await prisma.user.findUnique({ where: { id: customerId }, select: { id: true } });
  if (!customer) throw notFound("Customer not found");
  const [rows, total] = await Promise.all([
    prisma.customerNote.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.customerNote.count({ where: { customerId } }),
  ]);
  return { rows, total };
}

// ---------- Tickets ----------

export async function listOwnTickets(userId: string, limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.ticket.findMany({ where: { customerId: userId }, include: { messages: { select: { id: true }, } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.ticket.count({ where: { customerId: userId } }),
  ]);
  return { rows, total };
}

export async function createTicket(userId: string, input: TicketInput) {
  if (input.orderId) {
    const order = await prisma.order.findUnique({ where: { id: input.orderId }, select: { customerId: true } });
    if (!order || order.customerId !== userId) throw notFound("Order not found");
  }
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.create({
      data: { customerId: userId, orderId: input.orderId ?? null, subject: input.subject, priority: input.priority ?? "MEDIUM", status: "OPEN" },
    });
    await tx.ticketMessage.create({ data: { ticketId: ticket.id, authorId: userId, body: input.body } });
    return tx.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: { messages: true } });
  });
}

export async function getOwnTicket(userId: string, id: string) {
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: { messages: { include: { author: { select: { id: true, email: true } } }, orderBy: { createdAt: "asc" } } },
  });
  if (!ticket || ticket.customerId !== userId) throw notFound("Ticket not found");
  return ticket;
}

export async function addOwnTicketMessage(userId: string, id: string, body: string) {
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket || ticket.customerId !== userId) throw notFound("Ticket not found");
  if (ticket.status === "CLOSED" || ticket.status === "RESOLVED") throw conflict("Ticket is closed");
  const message = await prisma.ticketMessage.create({ data: { ticketId: id, authorId: userId, body } });
  if (ticket.status === "WAITING_CUSTOMER") {
    await prisma.ticket.update({ where: { id }, data: { status: "IN_PROGRESS" } });
  }
  return message;
}

export async function listTickets(filters: { status?: string; priority?: string; assigneeId?: string }, limit: number, offset: number) {
  const where: { status?: "OPEN" | "IN_PROGRESS" | "WAITING_CUSTOMER" | "RESOLVED" | "CLOSED"; priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT"; assigneeId?: string } = {};
  if (filters.status) where.status = filters.status as typeof where.status;
  if (filters.priority) where.priority = filters.priority as typeof where.priority;
  if (filters.assigneeId) where.assigneeId = filters.assigneeId;
  const [rows, total] = await Promise.all([
    prisma.ticket.findMany({ where, include: { customer: { select: { id: true, email: true } }, messages: { select: { id: true } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.ticket.count({ where }),
  ]);
  return { rows, total };
}

export async function getAdminTicket(id: string) {
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, email: true, phone: true } },
      messages: { include: { author: { select: { id: true, email: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!ticket) throw notFound("Ticket not found");
  return ticket;
}

export async function assignTicket(id: string, assigneeId: string, actorId: string, requestId: string) {
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) throw notFound("Ticket not found");
  const assignee = await prisma.user.findUnique({ where: { id: assigneeId }, include: { staffProfile: true } });
  if (!assignee) throw notFound("Assignee not found");
  if (!assignee.staffProfile) throw unprocessable("Assignee is not a staff user");
  const updated = await prisma.ticket.update({ where: { id }, data: { assigneeId, status: ticket.status === "OPEN" ? "IN_PROGRESS" : ticket.status } });
  await auditLog({ actorId, action: "ticket.assign", entityType: "Ticket", entityId: id, diff: { assigneeId }, requestId });
  return updated;
}

export async function replyTicket(id: string, body: string, actorId: string, requestId: string) {
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) throw notFound("Ticket not found");
  if (ticket.status === "CLOSED") throw conflict("Ticket is closed");
  const message = await prisma.ticketMessage.create({ data: { ticketId: id, authorId: actorId, body } });
  if (ticket.status === "OPEN") {
    await prisma.ticket.update({ where: { id }, data: { status: "IN_PROGRESS" } });
  }
  await auditLog({ actorId, action: "ticket.reply", entityType: "TicketMessage", entityId: message.id, diff: { ticketId: id }, requestId });
  return message;
}

export async function setTicketStatus(id: string, closed: boolean, actorId: string, requestId: string) {
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) throw notFound("Ticket not found");
  if (closed && ticket.status === "CLOSED") throw conflict("Ticket is already closed");
  if (!closed && ticket.status !== "CLOSED" && ticket.status !== "RESOLVED") throw conflict("Only a closed or resolved ticket can be reopened");
  const updated = await prisma.ticket.update({ where: { id }, data: { status: closed ? "CLOSED" : "OPEN" } });
  await auditLog({ actorId, action: closed ? "ticket.close" : "ticket.reopen", entityType: "Ticket", entityId: id, diff: { status: updated.status }, requestId });
  return updated;
}

// ---------- Account: profile & addresses ----------

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: safeUserSelect });
  if (!user) throw notFound("User not found");
  return user;
}

export async function updateProfile(userId: string, input: ProfileInput) {
  const data = {
    fullName: input.fullName,
    ...(input.dateOfBirth ? { dateOfBirth: new Date(input.dateOfBirth) } : {}),
  };
  return prisma.customerProfile.upsert({ where: { userId }, update: data, create: { userId, ...data } });
}

export async function listAddresses(userId: string) {
  return prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
}

export async function getAddress(userId: string, id: string) {
  return ownAddress(userId, id);
}

export async function createAddress(userId: string, input: AddressInput) {
  const phone = normalizePhone(input.phone);
  if (!phone) throw unprocessable("Invalid Bangladesh phone number");
  const existingCount = await prisma.address.count({ where: { userId } });
  return prisma.address.create({
    data: { userId, recipient: input.recipient, phone, division: input.division, district: input.district, area: input.area, lines: input.lines, postalCode: input.postalCode, type: input.type ?? "HOME", isDefault: existingCount === 0 },
  });
}

async function ownAddress(userId: string, id: string) {
  const address = await prisma.address.findUnique({ where: { id } });
  if (!address || address.userId !== userId) throw notFound("Address not found");
  return address;
}

export async function updateAddress(userId: string, id: string, input: AddressPatchInput) {
  const address = await ownAddress(userId, id);
  const patch: { recipient?: string; phone?: string; division?: string; district?: string; area?: string | null; lines?: string; postalCode?: string | null; type?: "HOME" | "OFFICE" | "OTHER"; isDefault?: boolean } = {};
  if (input.recipient !== undefined) patch.recipient = input.recipient;
  if (input.phone !== undefined) {
    const phone = normalizePhone(input.phone);
    if (!phone) throw unprocessable("Invalid Bangladesh phone number");
    patch.phone = phone;
  }
  if (input.division !== undefined) patch.division = input.division;
  if (input.district !== undefined) patch.district = input.district;
  if (input.area !== undefined) patch.area = input.area;
  if (input.lines !== undefined) patch.lines = input.lines;
  if (input.postalCode !== undefined) patch.postalCode = input.postalCode;
  if (input.type !== undefined) patch.type = input.type;
  if (input.isDefault === true && !address.isDefault) {
    await prisma.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
    patch.isDefault = true;
  }
  return prisma.address.update({ where: { id }, data: patch });
}

export async function deleteAddress(userId: string, id: string) {
  const address = await ownAddress(userId, id);
  await prisma.$transaction(async (tx) => {
    await tx.address.delete({ where: { id } });
    if (address.isDefault) {
      const oldest = await tx.address.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } });
      if (oldest) await tx.address.update({ where: { id: oldest.id }, data: { isDefault: true } });
    }
  });
}

// ---------- Wishlist ----------

export async function getWishlist(userId: string) {
  const wishlist = await prisma.wishlist.findFirst({
    where: { userId },
    include: { items: { include: { listing: { select: { id: true, slug: true, title: true, priceMinor: true, status: true } } }, orderBy: { createdAt: "desc" } } },
  });
  return wishlist?.items ?? [];
}

export async function addWishlistItem(userId: string, listingId: string) {
  const listing = await prisma.productListing.findUnique({ where: { id: listingId }, select: { id: true } });
  if (!listing) throw notFound("Listing not found");
  let wishlist = await prisma.wishlist.findFirst({ where: { userId } });
  if (!wishlist) wishlist = await prisma.wishlist.create({ data: { userId } });
  const existing = await prisma.wishlistItem.findUnique({ where: { wishlistId_listingId: { wishlistId: wishlist.id, listingId } } });
  if (existing) return existing;
  return prisma.wishlistItem.create({ data: { wishlistId: wishlist.id, listingId } });
}

export async function removeWishlistItem(userId: string, listingId: string) {
  const wishlist = await prisma.wishlist.findFirst({ where: { userId } });
  if (!wishlist) throw notFound("Wishlist item not found");
  const item = await prisma.wishlistItem.findUnique({ where: { wishlistId_listingId: { wishlistId: wishlist.id, listingId } } });
  if (!item) throw notFound("Wishlist item not found");
  await prisma.wishlistItem.delete({ where: { id: item.id } });
}

// ---------- Notifications & preferences ----------

export async function listNotifications(userId: string, limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.notification.count({ where: { userId } }),
  ]);
  return { rows, total };
}

export async function markNotificationRead(userId: string, id: string) {
  const notification = await prisma.notification.findUnique({ where: { id } });
  if (!notification || notification.userId !== userId) throw notFound("Notification not found");
  if (notification.readAt) return notification;
  return prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
}

export async function listPreferences(userId: string) {
  return prisma.notificationPreference.findMany({ where: { userId }, orderBy: { category: "asc" } });
}

export async function upsertPreference(userId: string, input: PreferenceInput) {
  return prisma.notificationPreference.upsert({
    where: { userId_channel_category: { userId, channel: input.channel, category: input.category } },
    update: { enabled: input.enabled },
    create: { userId, channel: input.channel, category: input.category, enabled: input.enabled },
  });
}

export function assertTicketOwner(ticket: { customerId: string | null }, userId: string): void {
  if (ticket.customerId !== userId) throw forbidden("Ticket belongs to another customer");
}
