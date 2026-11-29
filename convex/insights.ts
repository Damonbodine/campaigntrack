import { query } from "./_generated/server";
import { v } from "convex/values";
import { canSeeDonor, getUserWithRole, STAFF_ROLES } from "./lib/auth";
import { computeGivingStats, fiscalYearOf } from "./lib/giving";
import { loadResolvedSettings } from "./orgSettings";

/** Lifetime giving for one donor, across every campaign. */
export const donorStats = query({
  args: { donorId: v.id("donors") },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    const donor = await ctx.db.get(args.donorId);
    if (!donor || !canSeeDonor(user, donor)) return null;
    const settings = await loadResolvedSettings(ctx);
    const today = new Date().toISOString().slice(0, 10);
    const currentFiscalYear = fiscalYearOf(today, settings.fiscalYearStartMonth);
    const gifts = await ctx.db
      .query("gifts")
      .withIndex("by_donorId", (q) => q.eq("donorId", args.donorId))
      .take(2000);
    const stats = computeGivingStats(gifts, {
      fiscalYearStartMonth: settings.fiscalYearStartMonth,
      currentFiscalYear,
    });
    const household = donor.householdId ? await ctx.db.get(donor.householdId) : null;
    let householdTotal: number | null = null;
    let householdMemberCount = 0;
    if (household) {
      const members = (
        await ctx.db
          .query("donors")
          .withIndex("by_householdId", (q) => q.eq("householdId", household._id))
          .take(20)
      ).filter((m) => canSeeDonor(user, m));
      householdMemberCount = members.length;
      let total = 0;
      for (const m of members) {
        const mg =
          m._id === donor._id
            ? gifts
            : await ctx.db
                .query("gifts")
                .withIndex("by_donorId", (q) => q.eq("donorId", m._id))
                .take(1000);
        total += mg.reduce((s, g) => s + (g.giftType === "InKind" ? 0 : g.amount), 0);
      }
      householdTotal = total;
    }
    const pendingAcks = gifts.filter((g) => g.acknowledgmentStatus === "Pending").length;
    const calendarYears = [...new Set(gifts.map((g) => Number(g.giftDate.slice(0, 4))))]
      .filter((y) => Number.isFinite(y))
      .sort((a, b) => b - a);
    return {
      ...stats,
      currentFiscalYear,
      fiscalYearStartMonth: settings.fiscalYearStartMonth,
      pendingAcks,
      statementYears: calendarYears,
      household: household
        ? {
            _id: household._id,
            name: household.name,
            formalSalutation: household.formalSalutation ?? null,
            informalSalutation: household.informalSalutation ?? null,
            total: householdTotal ?? 0,
            memberCount: householdMemberCount,
          }
        : null,
    };
  },
});
