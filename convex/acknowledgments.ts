import { query, mutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  canSeeDonor,
  cleanText,
  donorDisplayName,
  getUserWithRole,
  isIsoDate,
  requireRole,
  STAFF_ROLES,
} from "./lib/auth";
import { emailConfigured, isValidEmail, queueEmail } from "./lib/email";
import {
  buildAcknowledgment,
  letterToHtml,
  letterToText,
  type Letter,
  type LetterHousehold,
  type ResolvedSettings,
} from "./lib/letters";
import { loadResolvedSettings } from "./orgSettings";

const MAX_BATCH = 100;

function todayOr(value: string | undefined): string {
  return value && isIsoDate(value) ? value : new Date().toISOString().slice(0, 10);
}

async function householdFor(ctx: QueryCtx, donor: Doc<"donors">): Promise<LetterHousehold> {
  if (!donor.householdId) return null;
  const h = await ctx.db.get(donor.householdId);
  return h ? { name: h.name, formalSalutation: h.formalSalutation, informalSalutation: h.informalSalutation } : null;
}

async function buildLetterFor(
  ctx: QueryCtx,
  settings: ResolvedSettings,
  gift: Doc<"gifts">,
  donor: Doc<"donors">,
  campaignNames: Map<string, string>,
  today: string
): Promise<Letter> {
  let campaignName = campaignNames.get(gift.campaignId);
  if (campaignName === undefined) {
    const campaign = await ctx.db.get(gift.campaignId);
    campaignName = campaign?.name ?? "";
    campaignNames.set(gift.campaignId, campaignName);
  }
  return buildAcknowledgment({
    settings,
    donor,
    household: await householdFor(ctx, donor),
    gift,
    campaignName,
    today,
  });
}

/** The acknowledgment queue: every gift still waiting on a thank-you. */
export const pending = query({
  args: {},
  handler: async (ctx) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    const gifts = await ctx.db
      .query("gifts")
      .withIndex("by_acknowledgmentStatus", (q) => q.eq("acknowledgmentStatus", "Pending"))
      .take(500);
    const donorCache = new Map<string, Doc<"donors"> | null>();
    const campaignCache = new Map<string, string>();
    const rows = [];
    for (const gift of gifts) {
      let donor = donorCache.get(gift.donorId);
      if (donor === undefined) {
        donor = await ctx.db.get(gift.donorId);
        donorCache.set(gift.donorId, donor);
      }
      if (!donor || !canSeeDonor(user, donor)) continue;
      let campaignName = campaignCache.get(gift.campaignId);
      if (campaignName === undefined) {
        campaignName = (await ctx.db.get(gift.campaignId))?.name ?? "";
        campaignCache.set(gift.campaignId, campaignName);
      }
      rows.push({
        giftId: gift._id,
        donorId: donor._id,
        donorName: donorDisplayName(donor),
        email: donor.email ?? null,
        hasEmail: isValidEmail(donor.email),
        hasAddress: Boolean(donor.street && donor.city),
        amount: gift.amount,
        giftDate: gift.giftDate,
        giftType: gift.giftType,
        inKindDescription: gift.inKindDescription ?? null,
        goodsServicesValue: gift.goodsServicesValue ?? null,
        designation: gift.designation ?? null,
        campaignName,
        daysWaiting: Math.max(0, Math.floor((Date.now() - gift._creationTime) / 86_400_000)),
      });
    }
    rows.sort((a, b) => a.giftDate.localeCompare(b.giftDate));
    return { rows, emailConfigured: emailConfigured() };
  },
});

/** Rendered letters for the print page and the preview. */
export const letters = query({
  args: { giftIds: v.array(v.id("gifts")), today: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    const today = todayOr(args.today);
    const settings = await loadResolvedSettings(ctx);
    const campaignNames = new Map<string, string>();
    const out = [];
    for (const giftId of args.giftIds.slice(0, MAX_BATCH)) {
      const gift = await ctx.db.get(giftId);
      if (!gift) continue;
      const donor = await ctx.db.get(gift.donorId);
      if (!donor || !canSeeDonor(user, donor)) continue;
      out.push({
        giftId: gift._id,
        donorId: donor._id,
        donorName: donorDisplayName(donor),
        hasEmail: isValidEmail(donor.email),
        acknowledgmentStatus: gift.acknowledgmentStatus,
        acknowledgmentDate: gift.acknowledgmentDate ?? null,
        acknowledgmentMethod: gift.acknowledgmentMethod ?? null,
        giftType: gift.giftType,
        amount: gift.amount,
        goodsServicesValue: gift.goodsServicesValue ?? null,
        goodsServicesDescription: gift.goodsServicesDescription ?? null,
        letter: await buildLetterFor(ctx, settings, gift, donor, campaignNames, today),
      });
    }
    return {
      settingsConfigured: settings.isConfigured,
      canEdit: user.role !== "BoardMember",
      letters: out,
    };
  },
});

async function loadWorkableGift(
  ctx: QueryCtx,
  user: Doc<"users">,
  giftId: Id<"gifts">
): Promise<{ gift: Doc<"gifts">; donor: Doc<"donors"> } | null> {
  const gift = await ctx.db.get(giftId);
  if (!gift) return null;
  const donor = await ctx.db.get(gift.donorId);
  if (!donor || !canSeeDonor(user, donor)) return null;
  return { gift, donor };
}

/** Record goods or services the donor received (quid-pro-quo disclosure). */
export const setGoodsServices = mutation({
  args: {
    giftId: v.id("gifts"),
    goodsServicesValue: v.optional(v.number()),
    goodsServicesDescription: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const found = await loadWorkableGift(ctx, user, args.giftId);
    if (!found) throw new Error("Gift not found");
    if (found.gift.giftType === "InKind") {
      throw new Error("In-kind gifts are described, not valued, on the letter");
    }
    const value = args.goodsServicesValue;
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > found.gift.amount)) {
      throw new Error("Value must be between 0 and the gift amount");
    }
    await ctx.db.patch(args.giftId, {
      goodsServicesValue: value && value > 0 ? Math.round(value * 100) / 100 : undefined,
      goodsServicesDescription: value && value > 0 ? cleanText(args.goodsServicesDescription, 300) : undefined,
    });
  },
});

/**
 * Close out a batch of acknowledgments.
 * - method "Print": marks each gift Sent (you mailed the printed letters).
 * - method "Email": emails every donor with an address and marks those Sent;
 *   donors without an email are left Pending and listed back to you.
 */
export const complete = mutation({
  args: {
    giftIds: v.array(v.id("gifts")),
    method: v.union(v.literal("Print"), v.literal("Email")),
    today: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    if (args.giftIds.length > MAX_BATCH) throw new Error(`At most ${MAX_BATCH} gifts at a time`);
    const today = todayOr(args.today);
    const settings = await loadResolvedSettings(ctx);
    const campaignNames = new Map<string, string>();
    const marked: Id<"gifts">[] = [];
    const skippedNoEmail: { giftId: Id<"gifts">; donorName: string }[] = [];
    let notFound = 0;
    let alreadyDone = 0;
    for (const giftId of args.giftIds) {
      const found = await loadWorkableGift(ctx, user, giftId);
      if (!found) {
        notFound += 1;
        continue;
      }
      const { gift, donor } = found;
      if (gift.acknowledgmentStatus === "Sent") {
        alreadyDone += 1;
        continue;
      }
      if (args.method === "Email") {
        if (!isValidEmail(donor.email)) {
          skippedNoEmail.push({ giftId, donorName: donorDisplayName(donor) });
          continue;
        }
        const letter = await buildLetterFor(ctx, settings, gift, donor, campaignNames, today);
        await queueEmail(ctx, {
          to: donor.email,
          subject: letter.subject,
          text: letterToText(letter),
          html: letterToHtml(letter),
          replyTo: settings.replyToEmail || undefined,
          kind: "GiftAcknowledgment",
          donorId: donor._id,
          giftId: gift._id,
          createdById: user._id,
        });
      }
      await ctx.db.patch(giftId, {
        acknowledgmentStatus: "Sent",
        acknowledgmentDate: today,
        acknowledgmentMethod: args.method,
        acknowledgedById: user._id,
      });
      marked.push(giftId);
    }
    return {
      marked: marked.length,
      skippedNoEmail,
      notFound,
      alreadyDone,
      emailDelivery: args.method === "Email" ? (emailConfigured() ? "sending" : "logged") : null,
    };
  },
});

/** Put a gift back in the queue (for a letter that needs re-sending). */
export const reopen = mutation({
  args: { giftId: v.id("gifts") },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const found = await loadWorkableGift(ctx, user, args.giftId);
    if (!found) throw new Error("Gift not found");
    await ctx.db.patch(args.giftId, {
      acknowledgmentStatus: "Pending",
      acknowledgmentDate: undefined,
      acknowledgmentMethod: undefined,
      acknowledgedById: undefined,
    });
  },
});
