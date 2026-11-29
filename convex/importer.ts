import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  canSeeDonor,
  cleanText,
  donorDisplayName,
  getUserWithRole,
  isIsoDate,
  requireRole,
  type Role,
} from "./lib/auth";
import { isValidEmail } from "./lib/email";
import { nameKey, normalizeEmail, normalizeStreet, normalizeZip } from "./lib/dedupe";

// CSV import. The browser parses and maps the file; these functions check for
// existing donors and write rows in capped batches.

const IMPORT_ROLES: Role[] = ["CampaignDirector", "DevelopmentOfficer"];
const MAX_CANDIDATES = 250;
const MAX_ROWS_PER_BATCH = 100;
const DONOR_SCAN_CAP = 8000;

const donorTypeV = v.union(
  v.literal("Individual"),
  v.literal("Corporation"),
  v.literal("Foundation"),
  v.literal("Organization"),
  v.literal("Anonymous")
);
const giftTypeV = v.union(
  v.literal("Cash"),
  v.literal("Check"),
  v.literal("CreditCard"),
  v.literal("Stock"),
  v.literal("InKind"),
  v.literal("DAF"),
  v.literal("Wire"),
  v.literal("Other")
);
const stageV = v.union(
  v.literal("Prospect"),
  v.literal("Identified"),
  v.literal("Qualified"),
  v.literal("Cultivated"),
  v.literal("Solicited"),
  v.literal("Pledged"),
  v.literal("Stewarding"),
  v.literal("Lapsed")
);
const tierV = v.union(
  v.literal("Leadership"),
  v.literal("Major"),
  v.literal("Mid"),
  v.literal("Annual"),
  v.literal("Prospect")
);

/**
 * Look for existing donors that match import rows: same email first, then the
 * same normalized name at the same ZIP or street.
 */
export const findMatches = query({
  args: {
    candidates: v.array(
      v.object({
        row: v.number(),
        email: v.optional(v.string()),
        firstName: v.optional(v.string()),
        lastName: v.optional(v.string()),
        zip: v.optional(v.string()),
        street: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, IMPORT_ROLES);
    if (!user) return null;
    if (args.candidates.length > MAX_CANDIDATES) throw new Error(`At most ${MAX_CANDIDATES} rows per check`);
    const donors = await ctx.db.query("donors").take(DONOR_SCAN_CAP);
    const byEmail = new Map<string, Doc<"donors">>();
    const byName = new Map<string, Doc<"donors">[]>();
    for (const d of donors) {
      const e = normalizeEmail(d.email);
      if (e && !byEmail.has(e)) byEmail.set(e, d);
      const k = nameKey(d.firstName, d.lastName);
      if (k !== "|") {
        const list = byName.get(k) ?? [];
        list.push(d);
        byName.set(k, list);
      }
    }
    const matches: {
      row: number;
      donorId: Id<"donors"> | null;
      donorName: string;
      matchType: "email" | "name+zip" | "name+street";
      detail: string;
      canMerge: boolean;
    }[] = [];
    for (const c of args.candidates) {
      let found: Doc<"donors"> | undefined;
      let matchType: "email" | "name+zip" | "name+street" = "email";
      const e = normalizeEmail(c.email);
      if (e) found = byEmail.get(e);
      if (!found) {
        const list = byName.get(nameKey(c.firstName, c.lastName)) ?? [];
        const zip = normalizeZip(c.zip);
        const street = normalizeStreet(c.street);
        for (const d of list) {
          if (street && normalizeStreet(d.street) === street) {
            found = d;
            matchType = "name+street";
            break;
          }
          if (zip && normalizeZip(d.zip) === zip) {
            found = d;
            matchType = "name+zip";
            break;
          }
        }
      }
      if (!found) continue;
      const visible = canSeeDonor(user, found);
      matches.push({
        row: c.row,
        donorId: visible ? found._id : null,
        donorName: visible ? donorDisplayName(found) : "An existing donor outside your portfolio",
        matchType,
        detail: visible ? [found.email, [found.city, found.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ") : "",
        canMerge: visible,
      });
    }
    return { matches, scanTruncated: donors.length === DONOR_SCAN_CAP };
  },
});

export const importBatch = mutation({
  args: {
    rows: v.array(
      v.object({
        row: v.number(),
        action: v.union(v.literal("create"), v.literal("merge")),
        mergeIntoId: v.optional(v.id("donors")),
        donor: v.object({
          firstName: v.string(),
          lastName: v.string(),
          email: v.optional(v.string()),
          phone: v.optional(v.string()),
          street: v.optional(v.string()),
          city: v.optional(v.string()),
          state: v.optional(v.string()),
          zip: v.optional(v.string()),
          organizationName: v.optional(v.string()),
          donorType: v.optional(donorTypeV),
          externalId: v.optional(v.string()),
          notes: v.optional(v.string()),
        }),
        gift: v.optional(
          v.object({
            amount: v.number(),
            giftDate: v.string(),
            giftType: giftTypeV,
            checkNumber: v.optional(v.string()),
            designation: v.optional(v.string()),
            inKindDescription: v.optional(v.string()),
          })
        ),
      })
    ),
    options: v.object({
      campaignId: v.optional(v.id("campaigns")),
      giftAcknowledgment: v.union(v.literal("NotRequired"), v.literal("Pending"), v.literal("Sent")),
      countTowardCampaign: v.boolean(),
      assignedOfficerId: v.optional(v.id("users")),
      defaultStage: stageV,
      defaultTier: tierV,
    }),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, IMPORT_ROLES);
    if (args.rows.length > MAX_ROWS_PER_BATCH) throw new Error(`At most ${MAX_ROWS_PER_BATCH} rows per batch`);

    // Officers import into their own portfolio; directors may pick an officer.
    let assignedOfficerId: Id<"users"> | undefined;
    if (user.role === "DevelopmentOfficer") {
      assignedOfficerId = user._id;
    } else if (args.options.assignedOfficerId) {
      const officer = await ctx.db.get(args.options.assignedOfficerId);
      if (!officer || officer.status !== "Active") throw new Error("Assigned officer not found");
      assignedOfficerId = officer._id;
    }

    let campaign: Doc<"campaigns"> | null = null;
    if (args.options.campaignId) {
      campaign = await ctx.db.get(args.options.campaignId);
      if (!campaign) throw new Error("Campaign not found");
    }

    const results: {
      row: number;
      status: "created" | "merged" | "error";
      donorId?: Id<"donors">;
      giftCreated: boolean;
      error?: string;
    }[] = [];
    let thermometerAdd = 0;
    const today = new Date().toISOString().slice(0, 10);

    for (const r of args.rows) {
      try {
        const d = r.donor;
        const firstName = cleanText(d.firstName, 100) ?? "";
        const lastName = cleanText(d.lastName, 100) ?? "";
        const organizationName = cleanText(d.organizationName, 200);
        if (!firstName && !lastName && !organizationName) throw new Error("Needs a name or organization");
        const email = cleanText(d.email, 254);
        if (email && !isValidEmail(email)) throw new Error("Email is not valid");
        const fields = {
          email: email?.toLowerCase(),
          phone: cleanText(d.phone, 40),
          street: cleanText(d.street, 200),
          city: cleanText(d.city, 100),
          state: cleanText(d.state, 50),
          zip: cleanText(d.zip, 20),
          organizationName,
          externalId: cleanText(d.externalId, 100),
        };
        const notes = cleanText(d.notes, 4000);
        // Check the gift before writing anything, so a bad row leaves no trace.
        if (r.gift) {
          if (!campaign) throw new Error("Choose a campaign to import gifts into");
          const g = r.gift;
          if (!Number.isFinite(g.amount) || g.amount <= 0 || g.amount > 1_000_000_000) {
            throw new Error("Gift amount is not valid");
          }
          if (!isIsoDate(g.giftDate)) throw new Error("Gift date is not valid");
          if (g.giftDate > today) throw new Error("Gift date is in the future");
        }

        let donorId: Id<"donors">;
        let status: "created" | "merged";
        if (r.action === "merge") {
          if (!r.mergeIntoId) throw new Error("No donor to merge into");
          const existing = await ctx.db.get(r.mergeIntoId);
          if (!existing || !canSeeDonor(user, existing)) throw new Error("Existing donor not found");
          // Fill only what is empty. Never overwrite what staff already entered.
          const patch: Partial<Doc<"donors">> = {};
          if (!existing.email && fields.email) patch.email = fields.email;
          if (!existing.phone && fields.phone) patch.phone = fields.phone;
          if (!existing.street && !existing.city && fields.street) {
            patch.street = fields.street;
            patch.city = fields.city;
            patch.state = fields.state;
            patch.zip = fields.zip;
          } else {
            if (!existing.city && fields.city) patch.city = fields.city;
            if (!existing.state && fields.state) patch.state = fields.state;
            if (!existing.zip && fields.zip) patch.zip = fields.zip;
          }
          if (!existing.organizationName && fields.organizationName) patch.organizationName = fields.organizationName;
          if (!existing.externalId && fields.externalId) patch.externalId = fields.externalId;
          if (!existing.relationshipNotes && notes) patch.relationshipNotes = notes;
          if (Object.keys(patch).length > 0) await ctx.db.patch(existing._id, patch);
          donorId = existing._id;
          status = "merged";
        } else {
          donorId = await ctx.db.insert("donors", {
            firstName: firstName || organizationName || "",
            lastName,
            ...fields,
            donorType: d.donorType ?? (organizationName && !firstName && !lastName ? "Organization" : "Individual"),
            cultivationStage: args.options.defaultStage,
            donorTier: args.options.defaultTier,
            assignedOfficerId,
            relationshipNotes: notes,
            status: "Active",
            createdAt: Date.now(),
          });
          status = "created";
        }

        let giftCreated = false;
        if (r.gift) {
          if (!campaign) throw new Error("Choose a campaign to import gifts into");
          const g = r.gift;
          await ctx.db.insert("gifts", {
            campaignId: campaign._id,
            donorId,
            amount: Math.round(g.amount * 100) / 100,
            giftDate: g.giftDate,
            giftType: g.giftType,
            checkNumber: cleanText(g.checkNumber, 50),
            inKindDescription: g.giftType === "InKind" ? cleanText(g.inKindDescription, 500) : undefined,
            designation: cleanText(g.designation, 200),
            isAnonymous: false,
            acknowledgmentStatus: args.options.giftAcknowledgment,
            acknowledgmentDate: args.options.giftAcknowledgment === "Sent" ? g.giftDate : undefined,
            receivedById: user._id,
            notes: "Imported from CSV",
            createdAt: Date.now(),
          });
          giftCreated = true;
          if (args.options.countTowardCampaign) thermometerAdd += g.amount;
        }
        results.push({ row: r.row, status, donorId, giftCreated });
      } catch (e) {
        results.push({
          row: r.row,
          status: "error",
          giftCreated: false,
          error: e instanceof Error ? e.message : "Could not import this row",
        });
      }
    }

    if (campaign && thermometerAdd > 0) {
      const latest = await ctx.db.get(campaign._id);
      if (latest) {
        const newAmount = (latest.thermometerAmount ?? 0) + thermometerAdd;
        await ctx.db.patch(latest._id, { thermometerAmount: newAmount });
        const milestones = await ctx.db
          .query("milestones")
          .withIndex("by_campaignId_status", (q) => q.eq("campaignId", latest._id).eq("status", "Pending"))
          .take(100);
        for (const m of milestones) {
          if (m.milestoneType === "Financial" && m.targetAmount !== undefined && newAmount >= m.targetAmount) {
            await ctx.db.patch(m._id, { status: "Achieved", achievedDate: today });
          }
        }
      }
    }

    return {
      results,
      created: results.filter((r) => r.status === "created").length,
      merged: results.filter((r) => r.status === "merged").length,
      errors: results.filter((r) => r.status === "error"),
      giftsCreated: results.filter((r) => r.giftCreated).length,
    };
  },
});

/** Officers to assign imported donors to (directors only). */
export const officers = query({
  args: {},
  handler: async (ctx) => {
    const user = await getUserWithRole(ctx, ["CampaignDirector"]);
    if (!user) return [];
    const rows = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "DevelopmentOfficer"))
      .take(100);
    return rows.filter((u) => u.status === "Active").map((u) => ({ _id: u._id, name: u.name }));
  },
});
