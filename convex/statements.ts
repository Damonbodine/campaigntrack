import { query, mutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  canSeeDonor,
  donorDisplayName,
  getUserWithRole,
  isIsoDate,
  requireRole,
  STAFF_ROLES,
} from "./lib/auth";
import { emailConfigured, isValidEmail, queueEmail } from "./lib/email";
import {
  buildStatement,
  letterToHtml,
  letterToText,
  summarizeStatement,
  type StatementGift,
} from "./lib/letters";
import { loadResolvedSettings } from "./orgSettings";

// Year-end giving statements are always by calendar year (Jan 1 - Dec 31),
// whatever the fiscal year, because that is the year donors file for.

const MAX_YEAR_GIFTS = 5000;
const MAX_PRINT = 200;
const MAX_EMAIL = 100;

function checkYear(year: number) {
  if (!Number.isInteger(year) || year < 1990 || year > 2100) throw new Error("Invalid year");
}

function todayOr(value: string | undefined): string {
  return value && isIsoDate(value) ? value : new Date().toISOString().slice(0, 10);
}

async function giftsInYear(ctx: QueryCtx, year: number) {
  const gifts = await ctx.db
    .query("gifts")
    .withIndex("by_giftDate", (q) => q.gte("giftDate", `${year}-01-01`).lte("giftDate", `${year}-12-31`))
    .take(MAX_YEAR_GIFTS + 1);
  return { gifts: gifts.slice(0, MAX_YEAR_GIFTS), truncated: gifts.length > MAX_YEAR_GIFTS };
}

async function groupVisible(ctx: QueryCtx, user: Doc<"users">, gifts: Doc<"gifts">[]) {
  const donorCache = new Map<string, Doc<"donors"> | null>();
  const groups = new Map<string, { donor: Doc<"donors">; gifts: Doc<"gifts">[] }>();
  for (const gift of gifts) {
    let donor = donorCache.get(gift.donorId);
    if (donor === undefined) {
      donor = await ctx.db.get(gift.donorId);
      donorCache.set(gift.donorId, donor);
    }
    if (!donor || !canSeeDonor(user, donor)) continue;
    const g: { donor: Doc<"donors">; gifts: Doc<"gifts">[] } = groups.get(donor._id) ?? { donor, gifts: [] };
    g.gifts.push(gift);
    groups.set(donor._id, g);
  }
  return groups;
}

async function withCampaignNames(ctx: QueryCtx, gifts: Doc<"gifts">[], cache: Map<string, string>) {
  const out: StatementGift[] = [];
  for (const g of gifts) {
    let name = cache.get(g.campaignId);
    if (name === undefined) {
      name = (await ctx.db.get(g.campaignId))?.name ?? "";
      cache.set(g.campaignId, name);
    }
    out.push({ ...g, campaignName: name });
  }
  return out;
}

/** Everyone who gave in `year`, with totals, for the batch view. */
export const donorsForYear = query({
  args: { year: v.number() },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    checkYear(args.year);
    const { gifts, truncated } = await giftsInYear(ctx, args.year);
    const groups = await groupVisible(ctx, user, gifts);

    // Most recent statement email per donor for this year.
    const recentStatements = await ctx.db
      .query("outbox")
      .order("desc")
      .take(1000);
    const emailedAt = new Map<string, number>();
    for (const row of recentStatements) {
      if (row.kind === "YearEndStatement" && row.taxYear === args.year && row.donorId && !emailedAt.has(row.donorId)) {
        emailedAt.set(row.donorId, row.createdAt);
      }
    }

    const rows = [...groups.values()].map(({ donor, gifts: dg }) => {
      const t = summarizeStatement(dg);
      return {
        donorId: donor._id,
        donorName: donorDisplayName(donor),
        sortName: `${donor.lastName} ${donor.firstName}`.toLowerCase(),
        hasEmail: isValidEmail(donor.email),
        hasAddress: Boolean(donor.street && donor.city),
        giftCount: t.count,
        total: t.cash,
        goods: t.goods,
        inKindCount: t.inKindCount,
        emailedAt: emailedAt.get(donor._id) ?? null,
      };
    });
    rows.sort((a, b) => a.sortName.localeCompare(b.sortName));
    return {
      year: args.year,
      rows,
      truncated,
      emailConfigured: emailConfigured(),
      totals: {
        donors: rows.length,
        amount: rows.reduce((s, r) => s + r.total, 0),
      },
    };
  },
});

/** Rendered statements. Omit donorIds for everyone who gave that year. */
export const build = query({
  args: {
    year: v.number(),
    donorIds: v.optional(v.array(v.id("donors"))),
    today: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    checkYear(args.year);
    const today = todayOr(args.today);
    const settings = await loadResolvedSettings(ctx);
    const { gifts, truncated } = await giftsInYear(ctx, args.year);
    const groups = await groupVisible(ctx, user, gifts);
    const wanted = args.donorIds ? new Set<string>(args.donorIds.slice(0, MAX_PRINT)) : null;
    const campaignCache = new Map<string, string>();
    const entries = [...groups.values()]
      .filter((g) => !wanted || wanted.has(g.donor._id))
      .sort((a, b) =>
        `${a.donor.lastName} ${a.donor.firstName}`.localeCompare(`${b.donor.lastName} ${b.donor.firstName}`)
      )
      .slice(0, MAX_PRINT);
    const statements = [];
    for (const { donor, gifts: dg } of entries) {
      const household = donor.householdId ? await ctx.db.get(donor.householdId) : null;
      statements.push({
        donorId: donor._id,
        donorName: donorDisplayName(donor),
        hasEmail: isValidEmail(donor.email),
        letter: buildStatement({
          settings,
          donor,
          household: household
            ? { name: household.name, formalSalutation: household.formalSalutation, informalSalutation: household.informalSalutation }
            : null,
          year: args.year,
          gifts: await withCampaignNames(ctx, dg, campaignCache),
          today,
        }),
      });
    }
    return {
      year: args.year,
      truncated: truncated || groups.size > MAX_PRINT,
      settingsConfigured: settings.isConfigured,
      statements,
    };
  },
});

/** Email statements to the chosen donors. Donors without email are listed back. */
export const emailBatch = mutation({
  args: {
    year: v.number(),
    donorIds: v.array(v.id("donors")),
    today: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    checkYear(args.year);
    if (args.donorIds.length > MAX_EMAIL) throw new Error(`At most ${MAX_EMAIL} statements at a time`);
    const today = todayOr(args.today);
    const settings = await loadResolvedSettings(ctx);
    const campaignCache = new Map<string, string>();
    let queued = 0;
    const skippedNoEmail: { donorId: Id<"donors">; donorName: string }[] = [];
    let noGifts = 0;
    for (const donorId of args.donorIds) {
      const donor = await ctx.db.get(donorId);
      if (!donor || !canSeeDonor(user, donor)) continue;
      if (!isValidEmail(donor.email)) {
        skippedNoEmail.push({ donorId, donorName: donorDisplayName(donor) });
        continue;
      }
      const dg = (
        await ctx.db
          .query("gifts")
          .withIndex("by_donorId", (q) => q.eq("donorId", donorId))
          .take(2000)
      ).filter((g) => g.giftDate.startsWith(`${args.year}-`));
      if (dg.length === 0) {
        noGifts += 1;
        continue;
      }
      const household = donor.householdId ? await ctx.db.get(donor.householdId) : null;
      const letter = buildStatement({
        settings,
        donor,
        household: household
          ? { name: household.name, formalSalutation: household.formalSalutation, informalSalutation: household.informalSalutation }
          : null,
        year: args.year,
        gifts: await withCampaignNames(ctx, dg, campaignCache),
        today,
      });
      await queueEmail(ctx, {
        to: donor.email,
        subject: letter.subject,
        text: letterToText(letter),
        html: letterToHtml(letter),
        replyTo: settings.replyToEmail || undefined,
        kind: "YearEndStatement",
        donorId: donor._id,
        taxYear: args.year,
        createdById: user._id,
      });
      queued += 1;
    }
    return {
      queued,
      skippedNoEmail,
      noGifts,
      emailDelivery: emailConfigured() ? "sending" : "logged",
    };
  },
});
