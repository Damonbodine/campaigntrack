import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";

// Shared email layer.
//
// Every message is written to the `outbox` table first, then an internal
// action delivers it. With RESEND_API_KEY and EMAIL_FROM set on the Convex
// deployment it goes out through Resend's HTTP API; without them the row is
// marked "Logged" so staff can still see exactly what would have been sent.

export type EmailKind = "GiftAcknowledgment" | "YearEndStatement" | "Other";

export type QueuedEmail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  kind: EmailKind;
  donorId?: Id<"donors">;
  giftId?: Id<"gifts">;
  taxYear?: number;
  createdById?: Id<"users">;
};

const EMAIL_RE = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]+$/;

export function isValidEmail(value: string | undefined | null): value is string {
  if (!value) return false;
  const v = value.trim();
  return v.length <= 254 && EMAIL_RE.test(v);
}

/** True when the deployment has what it needs to send real email. */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

/** Record the message and schedule delivery. Returns the outbox row id. */
export async function queueEmail(ctx: MutationCtx, msg: QueuedEmail): Promise<Id<"outbox">> {
  if (!isValidEmail(msg.to)) throw new Error("Invalid recipient address");
  const subject = msg.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 300);
  const replyTo = msg.replyTo && isValidEmail(msg.replyTo) ? msg.replyTo.trim() : undefined;
  const outboxId = await ctx.db.insert("outbox", {
    to: msg.to.trim(),
    subject,
    text: msg.text.slice(0, 100_000),
    html: msg.html ? msg.html.slice(0, 200_000) : undefined,
    replyTo,
    kind: msg.kind,
    status: "Queued",
    donorId: msg.donorId,
    giftId: msg.giftId,
    taxYear: msg.taxYear,
    attempts: 0,
    createdById: msg.createdById,
    createdAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId });
  return outboxId;
}
