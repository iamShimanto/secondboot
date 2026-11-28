// Local notification adapter — the dev stand-in for email/SMS providers.
// send() writes a structured log line and persists a Notification row plus a
// NotificationDelivery row marked SENT. Swap the body of send() for a real
// provider (SMTP/SMS API) when one is configured; the persistence contract
// stays the same.
import type { NotificationChannel } from "@prisma/client";
import { prisma } from "../../lib/prisma";

export interface NotifyInput {
  userId?: string | null;
  templateKey?: string | null;
  channel: NotificationChannel;
  subject?: string | null;
  body: string;
}

export interface NotifyResult {
  notificationId: string;
  deliveryId: string;
  status: string;
}

export async function sendNotification(input: NotifyInput): Promise<NotifyResult> {
  const notification = await prisma.notification.create({
    data: {
      userId: input.userId ?? null,
      templateKey: input.templateKey ?? null,
      channel: input.channel,
      subject: input.subject ?? null,
      body: input.body,
    },
  });
  const delivery = await prisma.notificationDelivery.create({
    data: {
      notificationId: notification.id,
      channel: input.channel,
      status: "SENT",
      attempts: 1,
    },
  });
  // Structured log — the local "send". Never log message bodies with PII
  // beyond what the caller already put in the notification record.
  process.stdout.write(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: "info",
      msg: "Local notification sent",
      notificationId: notification.id,
      channel: input.channel,
      templateKey: input.templateKey ?? null,
      userId: input.userId ?? null,
    }) + "\n",
  );
  return { notificationId: notification.id, deliveryId: delivery.id, status: "SENT" };
}

/** Convenience wrapper used by services: notify one user on one channel. */
export async function notifyUser(
  userId: string,
  templateKey: string,
  channel: NotificationChannel,
  subject: string,
  body: string,
): Promise<NotifyResult> {
  // Respect the user's opt-out for this channel+category where one exists.
  const preference = await prisma.notificationPreference.findUnique({
    where: { userId_channel_category: { userId, channel, category: templateKey } },
  });
  if (preference && !preference.enabled) {
    const notification = await prisma.notification.create({
      data: { userId, templateKey, channel, subject, body },
    });
    const delivery = await prisma.notificationDelivery.create({
      data: { notificationId: notification.id, channel, status: "SKIPPED", attempts: 0, lastError: "User opted out of this channel for this category" },
    });
    return { notificationId: notification.id, deliveryId: delivery.id, status: "SKIPPED" };
  }
  return sendNotification({ userId, templateKey, channel, subject, body });
}
