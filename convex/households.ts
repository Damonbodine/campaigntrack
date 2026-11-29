import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  canSeeDonor,
  cleanText,
  donorDisplayName,
  getUserWithRole,
  requireRole,
  STAFF_ROLES,
} from "./lib/auth";
import { computeGivingStats, fiscalYearOf } from "./lib/giving";
import { loadResolvedSettings } from "./orgSettings";

async function visibleMembers(ctx: QueryCtx, user: Doc<"users">, householdId: Id<"households">) {
  const members = await ctx.db
    .query("donors")
    .withIndex("by_householdId", (q) => q.eq("householdId", householdId))
    .take(20);
  return members.filter((d) => canSeeDonor(user, d));
}

/** Households for pickers. Names only; giving stays behind donor access. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return [];
    let rows: Doc<"households">[];
    if (user.role === "DevelopmentOfficer") {
      // Officers only see households that include one of their donors.
      const mine = await ctx.db
        .query("donors")
        .withIndex("by_assignedOfficerId", (q) => q.eq("assignedOfficerId", user._id))
        .take(1000);
      const ids = [...new Set(mine.map((d) => d.householdId).filter((id): id is Id<"households"> => Boolean(id)))];
      rows = [];
      for (const id of ids.slice(0, 500)) {
        const h = await ctx.db.get(id);
        if (h) rows.push(h);
      }
    } else {
      rows = await ctx.db.query("households").order("desc").take(500);
    }
    return rows
      .map((h) => ({
        _id: h._id,
        name: h.name,
        formalSalutation: h.formalSalutation ?? null,
        informalSalutation: h.informalSalutation ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** A household with its (visible) members and combined giving. */
export const get = query({
  args: { householdId: v.id("households") },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    const household = await ctx.db.get(args.householdId);
    if (!household) return null;
    const members = await visibleMembers(ctx, user, args.householdId);
    if (members.length === 0) return null;
    const settings = await loadResolvedSettings(ctx);
    const today = new Date().toISOString().slice(0, 10);
    const currentFiscalYear = fiscalYearOf(today, settings.fiscalYearStartMonth);
    const allGifts: Doc<"gifts">[] = [];
    const memberRows = [];
    for (const m of members) {
      const gifts = await ctx.db
        .query("gifts")
        .withIndex("by_donorId", (q) => q.eq("donorId", m._id))
        .take(1000);
      allGifts.push(...gifts);
      const stats = computeGivingStats(gifts, {
        fiscalYearStartMonth: settings.fiscalYearStartMonth,
        currentFiscalYear,
      });
      memberRows.push({
        donorId: m._id,
        name: donorDisplayName(m),
        total: stats.total,
        giftCount: stats.giftCount,
        lastGiftDate: stats.lastGiftDate,
      });
    }
    const combined = computeGivingStats(allGifts, {
      fiscalYearStartMonth: settings.fiscalYearStartMonth,
      currentFiscalYear,
    });
    return {
      _id: household._id,
      name: household.name,
      formalSalutation: household.formalSalutation ?? "",
      informalSalutation: household.informalSalutation ?? "",
      members: memberRows,
      combined,
    };
  },
});

/** Likely household members: same last name at the same street or ZIP. */
export const suggestMembers = query({
  args: { donorId: v.id("donors") },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return [];
    const donor = await ctx.db.get(args.donorId);
    if (!donor || !canSeeDonor(user, donor)) return [];
    const last = donor.lastName.trim().toLowerCase();
    const street = (donor.street ?? "").trim().toLowerCase();
    const zip = (donor.zip ?? "").trim().slice(0, 5);
    if (!last || (!street && !zip)) return [];
    const pool = await ctx.db.query("donors").take(3000);
    return pool
      .filter((d) => d._id !== donor._id && canSeeDonor(user, d) && d.householdId !== donor.householdId)
      .filter((d) => {
        if (d.lastName.trim().toLowerCase() !== last) return false;
        const sameStreet = street && (d.street ?? "").trim().toLowerCase() === street;
        const sameZip = zip && (d.zip ?? "").trim().slice(0, 5) === zip;
        return Boolean(sameStreet || sameZip);
      })
      .slice(0, 5)
      .map((d) => ({ donorId: d._id, name: donorDisplayName(d), householdId: d.householdId ?? null }));
  },
});

async function requireWorkableDonor(ctx: QueryCtx, user: Doc<"users">, donorId: Id<"donors">) {
  const donor = await ctx.db.get(donorId);
  if (!donor || !canSeeDonor(user, donor)) throw new Error("Donor not found");
  return donor;
}

export const create = mutation({
  args: {
    name: v.string(),
    formalSalutation: v.optional(v.string()),
    informalSalutation: v.optional(v.string()),
    donorIds: v.array(v.id("donors")),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const name = cleanText(args.name, 150);
    if (!name) throw new Error("Household name is required");
    if (args.donorIds.length === 0 || args.donorIds.length > 10) {
      throw new Error("A household needs 1 to 10 members");
    }
    const donors = [];
    for (const id of args.donorIds) donors.push(await requireWorkableDonor(ctx, user, id));
    const householdId = await ctx.db.insert("households", {
      name,
      formalSalutation: cleanText(args.formalSalutation, 200),
      informalSalutation: cleanText(args.informalSalutation, 200),
      createdById: user._id,
      createdAt: Date.now(),
    });
    for (const d of donors) {
      const previous = d.householdId;
      await ctx.db.patch(d._id, { householdId });
      if (previous) await deleteIfEmpty(ctx, previous);
    }
    return householdId;
  },
});

export const update = mutation({
  args: {
    householdId: v.id("households"),
    name: v.string(),
    formalSalutation: v.optional(v.string()),
    informalSalutation: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const household = await ctx.db.get(args.householdId);
    if (!household) throw new Error("Household not found");
    if ((await visibleMembers(ctx, user, args.householdId)).length === 0) throw new Error("Household not found");
    const name = cleanText(args.name, 150);
    if (!name) throw new Error("Household name is required");
    await ctx.db.patch(args.householdId, {
      name,
      formalSalutation: cleanText(args.formalSalutation, 200),
      informalSalutation: cleanText(args.informalSalutation, 200),
    });
  },
});

async function deleteIfEmpty(ctx: MutationCtx, householdId: Id<"households">) {
  const remaining = await ctx.db
    .query("donors")
    .withIndex("by_householdId", (q) => q.eq("householdId", householdId))
    .first();
  if (!remaining) await ctx.db.delete(householdId);
}

/** Move a donor into a household, or out of one (householdId omitted). */
export const setDonorHousehold = mutation({
  args: { donorId: v.id("donors"), householdId: v.optional(v.id("households")) },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const donor = await requireWorkableDonor(ctx, user, args.donorId);
    if (args.householdId) {
      const household = await ctx.db.get(args.householdId);
      if (!household) throw new Error("Household not found");
      const count = (
        await ctx.db
          .query("donors")
          .withIndex("by_householdId", (q) => q.eq("householdId", args.householdId))
          .take(11)
      ).length;
      if (count >= 10) throw new Error("That household already has 10 members");
    }
    const previous = donor.householdId;
    await ctx.db.patch(args.donorId, { householdId: args.householdId });
    if (previous && previous !== args.householdId) await deleteIfEmpty(ctx, previous);
  },
});
