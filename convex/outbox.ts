import { query, mutation, internalMutation, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { getUserWithRole, requireRole } from "./lib/auth";
import { emailConfigured } from "./lib/email";

const MAX_ATTEMPTS = 4;

const statusValidator = v.union(
  v.literal("Queued"),
  v.literal("Sending"),
  v.literal("Sent"),
  v.literal("Logged"),
  v.literal("Failed")
);

// ---------- staff-facing ----------

/** Whether real email is on. Never exposes the API key. */
export const config = query({
  args: {},
  handler: async (ctx) => {
    const user = await getUserWithRole(ctx, ["CampaignDirector", "DevelopmentOfficer", "DataEntry"]);
    if (!user) return null;
    return {
      configured: emailConfigured(),
      from: user.role === "CampaignDirector" ? process.env.EMAIL_FROM ?? null : null,
    };
  },
});

export const list = query({
  args: { status: v.optional(statusValidator) },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, ["CampaignDirector", "DevelopmentOfficer", "DataEntry"]);
    if (!user) return [];
    const rows: Doc<"outbox">[] = args.status
      ? await ctx.db
          .query("outbox")
          .withIndex("by_status", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(200)
      : await ctx.db.query("outbox").order("desc").take(200);
    const visible: Doc<"outbox">[] = [];
    const donorCache = new Map<string, Doc<"donors"> | null>();
    for (const row of rows) {
      if (user.role === "DevelopmentOfficer") {
        if (!row.donorId) continue;
        let donor = donorCache.get(row.donorId);
        if (donor === undefined) {
          donor = await ctx.db.get(row.donorId);
          donorCache.set(row.donorId, donor);
        }
        if (!donor || donor.assignedOfficerId !== user._id) continue;
      }
      visible.push(row);
    }
    return visible.map((row) => ({
      _id: row._id,
      to: row.to,
      subject: row.subject,
      text: row.text,
      kind: row.kind,
      status: row.status,
      donorId: row.donorId,
      giftId: row.giftId,
      taxYear: row.taxYear,
      error: row.error,
      attempts: row.attempts,
      createdAt: row.createdAt,
      sentAt: row.sentAt,
    }));
  },
});

/** Re-send a failed (or logged, once email is set up) message. Director only. */
export const retry = mutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, args) => {
    await requireRole(ctx, ["CampaignDirector"]);
    const row = await ctx.db.get(args.outboxId);
    if (!row) throw new Error("Message not found");
    if (row.status !== "Failed" && row.status !== "Logged") {
      throw new Error("Only failed or logged messages can be re-sent");
    }
    await ctx.db.patch(args.outboxId, { status: "Queued", error: undefined, attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId: args.outboxId });
  },
});

// ---------- delivery (internal) ----------

export const claim = internalMutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.outboxId);
    if (!row || (row.status !== "Queued" && row.status !== "Sending")) return null;
    await ctx.db.patch(args.outboxId, { status: "Sending", attempts: row.attempts + 1 });
    return {
      to: row.to,
      subject: row.subject,
      text: row.text,
      html: row.html,
      replyTo: row.replyTo,
      attempts: row.attempts + 1,
    };
  },
});

export const markResult = internalMutation({
  args: {
    outboxId: v.id("outbox"),
    status: statusValidator,
    providerId: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.outboxId);
    if (!row) return;
    await ctx.db.patch(args.outboxId, {
      status: args.status,
      providerId: args.providerId,
      error: args.error ? args.error.slice(0, 1000) : undefined,
      sentAt: args.status === "Sent" ? Date.now() : row.sentAt,
    });
  },
});

export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, args): Promise<void> => {
    const msg = await ctx.runMutation(internal.outbox.claim, { outboxId: args.outboxId });
    if (!msg) return;

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey || !from) {
      await ctx.runMutation(internal.outbox.markResult, {
        outboxId: args.outboxId,
        status: "Logged",
      });
      return;
    }

    let retryable = false;
    let error = "";
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          // Resend drops duplicates with the same key, so a retry after a
          // timeout cannot double-send.
          "Idempotency-Key": `campaigntrack-${args.outboxId}`,
        },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          text: msg.text,
          ...(msg.html ? { html: msg.html } : {}),
          ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
        }),
      });
      if (response.ok) {
        const data = (await response.json().catch(() => ({}))) as { id?: unknown };
        await ctx.runMutation(internal.outbox.markResult, {
          outboxId: args.outboxId,
          status: "Sent",
          providerId: typeof data.id === "string" ? data.id : undefined,
        });
        return;
      }
      retryable = response.status === 429 || response.status >= 500;
      const body = await response.text().catch(() => "");
      error = `Resend ${response.status}: ${body.slice(0, 500)}`;
    } catch (e) {
      retryable = true;
      error = e instanceof Error ? e.message : String(e);
    }

    if (retryable && msg.attempts < MAX_ATTEMPTS) {
      await ctx.runMutation(internal.outbox.markResult, {
        outboxId: args.outboxId,
        status: "Queued",
        error,
      });
      // 30s, 2m, 8m
      const delay = 30_000 * Math.pow(4, msg.attempts - 1);
      await ctx.scheduler.runAfter(delay, internal.outbox.deliver, { outboxId: args.outboxId });
      return;
    }
    await ctx.runMutation(internal.outbox.markResult, {
      outboxId: args.outboxId,
      status: "Failed",
      error,
    });
  },
});
