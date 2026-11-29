import { query } from "./_generated/server";
import { paginationOptsValidator } from "convex/server";
import type { Doc } from "./_generated/dataModel";
import { getUserWithRole } from "./lib/auth";

// Full-data CSV export, one page at a time so no single call reads too much.
// Campaign Directors only: this is every donor's contact details and giving.

const MAX_PAGE = 500;

function clampOpts<T extends { numItems: number }>(opts: T): T {
  return { ...opts, numItems: Math.max(1, Math.min(MAX_PAGE, Math.floor(opts.numItems))) };
}

export const donorsPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, ["CampaignDirector"]);
    if (!user) return null;
    const result = await ctx.db.query("donors").paginate(clampOpts(args.paginationOpts));
    const officers = new Map<string, string>();
    const households = new Map<string, string>();
    const page = [];
    for (const d of result.page) {
      let officer = "";
      if (d.assignedOfficerId) {
        officer = officers.get(d.assignedOfficerId) ?? "";
        if (!officers.has(d.assignedOfficerId)) {
          officer = (await ctx.db.get(d.assignedOfficerId))?.name ?? "";
          officers.set(d.assignedOfficerId, officer);
        }
      }
      let household = "";
      if (d.householdId) {
        household = households.get(d.householdId) ?? "";
        if (!households.has(d.householdId)) {
          household = (await ctx.db.get(d.householdId))?.name ?? "";
          households.set(d.householdId, household);
        }
      }
      page.push({
        id: d._id,
        firstName: d.firstName,
        lastName: d.lastName,
        organizationName: d.organizationName ?? "",
        email: d.email ?? "",
        phone: d.phone ?? "",
        street: d.street ?? "",
        city: d.city ?? "",
        state: d.state ?? "",
        zip: d.zip ?? "",
        donorType: d.donorType,
        cultivationStage: d.cultivationStage,
        donorTier: d.donorTier,
        capacity: d.capacity ?? "",
        status: d.status,
        assignedOfficer: officer,
        household,
        externalId: d.externalId ?? "",
        createdAt: new Date(d.createdAt).toISOString().slice(0, 10),
      });
    }
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

export const giftsPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, ["CampaignDirector"]);
    if (!user) return null;
    const result = await ctx.db.query("gifts").paginate(clampOpts(args.paginationOpts));
    const donors = new Map<string, Doc<"donors"> | null>();
    const campaigns = new Map<string, string>();
    const page = [];
    for (const g of result.page) {
      let donor = donors.get(g.donorId);
      if (donor === undefined) {
        donor = await ctx.db.get(g.donorId);
        donors.set(g.donorId, donor);
      }
      let campaign = campaigns.get(g.campaignId);
      if (campaign === undefined) {
        campaign = (await ctx.db.get(g.campaignId))?.name ?? "";
        campaigns.set(g.campaignId, campaign);
      }
      page.push({
        id: g._id,
        donorId: g.donorId,
        donorFirstName: donor?.firstName ?? "",
        donorLastName: donor?.lastName ?? "",
        donorEmail: donor?.email ?? "",
        campaign,
        amount: g.amount,
        giftDate: g.giftDate,
        giftType: g.giftType,
        checkNumber: g.checkNumber ?? "",
        inKindDescription: g.inKindDescription ?? "",
        designation: g.designation ?? "",
        isAnonymous: g.isAnonymous ? "yes" : "no",
        acknowledgmentStatus: g.acknowledgmentStatus,
        acknowledgmentDate: g.acknowledgmentDate ?? "",
        acknowledgmentMethod: g.acknowledgmentMethod ?? "",
        goodsServicesValue: g.goodsServicesValue ?? "",
        goodsServicesDescription: g.goodsServicesDescription ?? "",
        pledgeId: g.pledgeId ?? "",
        notes: g.notes ?? "",
      });
    }
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

export const pledgesPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, ["CampaignDirector"]);
    if (!user) return null;
    const result = await ctx.db.query("pledges").paginate(clampOpts(args.paginationOpts));
    const donors = new Map<string, Doc<"donors"> | null>();
    const campaigns = new Map<string, string>();
    const page = [];
    for (const p of result.page) {
      let donor = donors.get(p.donorId);
      if (donor === undefined) {
        donor = await ctx.db.get(p.donorId);
        donors.set(p.donorId, donor);
      }
      let campaign = campaigns.get(p.campaignId);
      if (campaign === undefined) {
        campaign = (await ctx.db.get(p.campaignId))?.name ?? "";
        campaigns.set(p.campaignId, campaign);
      }
      page.push({
        id: p._id,
        donorId: p.donorId,
        donorFirstName: donor?.firstName ?? "",
        donorLastName: donor?.lastName ?? "",
        campaign,
        totalAmount: p.totalAmount,
        amountPaid: p.amountPaid,
        amountRemaining: p.amountRemaining,
        pledgeDate: p.pledgeDate,
        startDate: p.startDate,
        endDate: p.endDate,
        frequency: p.frequency,
        numberOfPayments: p.numberOfPayments,
        status: p.status,
        designation: p.designation ?? "",
        isAnonymous: p.isAnonymous ? "yes" : "no",
        notes: p.notes ?? "",
      });
    }
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});
