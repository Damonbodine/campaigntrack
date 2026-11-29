import { query, mutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { getUserWithRole, requireRole, STAFF_ROLES } from "./lib/auth";
import { isValidEmail } from "./lib/email";
import { LETTER_DEFAULTS, resolveSettings, type ResolvedSettings } from "./lib/letters";

export async function loadSettingsRow(ctx: QueryCtx): Promise<Doc<"orgSettings"> | null> {
  return await ctx.db.query("orgSettings").first();
}

export async function loadResolvedSettings(ctx: QueryCtx): Promise<ResolvedSettings> {
  return resolveSettings(await loadSettingsRow(ctx));
}

/** Saved values (blank when unset) plus the defaults the letters fall back to. */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    const row = await loadSettingsRow(ctx);
    return {
      saved: {
        legalName: row?.legalName ?? "",
        ein: row?.ein ?? "",
        street: row?.street ?? "",
        city: row?.city ?? "",
        state: row?.state ?? "",
        zip: row?.zip ?? "",
        phone: row?.phone ?? "",
        website: row?.website ?? "",
        signerName: row?.signerName ?? "",
        signerTitle: row?.signerTitle ?? "",
        replyToEmail: row?.replyToEmail ?? "",
        ackSubject: row?.ackSubject ?? "",
        ackTemplate: row?.ackTemplate ?? "",
        noGoodsText: row?.noGoodsText ?? "",
        quidProQuoText: row?.quidProQuoText ?? "",
        inKindText: row?.inKindText ?? "",
        receiptFooter: row?.receiptFooter ?? "",
        statementSubject: row?.statementSubject ?? "",
        statementTemplate: row?.statementTemplate ?? "",
        fiscalYearStartMonth: row?.fiscalYearStartMonth ?? 1,
        upgradeThreshold: row?.upgradeThreshold ?? 1000,
      },
      resolved: resolveSettings(row),
      defaults: LETTER_DEFAULTS,
      canEdit: user.role === "CampaignDirector",
      updatedAt: row?.updatedAt ?? null,
    };
  },
});

const LIMITS: Record<string, number> = {
  legalName: 200,
  ein: 20,
  street: 200,
  city: 100,
  state: 50,
  zip: 20,
  phone: 40,
  website: 200,
  signerName: 120,
  signerTitle: 120,
  replyToEmail: 254,
  ackSubject: 300,
  ackTemplate: 6000,
  noGoodsText: 1500,
  quidProQuoText: 2000,
  inKindText: 2000,
  receiptFooter: 2000,
  statementSubject: 300,
  statementTemplate: 6000,
};

export const update = mutation({
  args: {
    legalName: v.string(),
    ein: v.string(),
    street: v.string(),
    city: v.string(),
    state: v.string(),
    zip: v.string(),
    phone: v.string(),
    website: v.string(),
    signerName: v.string(),
    signerTitle: v.string(),
    replyToEmail: v.string(),
    ackSubject: v.string(),
    ackTemplate: v.string(),
    noGoodsText: v.string(),
    quidProQuoText: v.string(),
    inKindText: v.string(),
    receiptFooter: v.string(),
    statementSubject: v.string(),
    statementTemplate: v.string(),
    fiscalYearStartMonth: v.number(),
    upgradeThreshold: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["CampaignDirector"]);
    const { fiscalYearStartMonth, upgradeThreshold, ...text } = args;
    const clean: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(text)) {
      const max = LIMITS[key] ?? 500;
      if (value.length > max) throw new Error(`${key} is too long (max ${max} characters)`);
      const trimmed = value.trim();
      clean[key] = trimmed ? trimmed : undefined;
    }
    if (clean.replyToEmail && !isValidEmail(clean.replyToEmail)) {
      throw new Error("Reply-to email is not a valid address");
    }
    if (clean.ein && !/^\d{2}-?\d{7}$/.test(clean.ein)) {
      throw new Error("EIN should look like 12-3456789");
    }
    if (!Number.isInteger(fiscalYearStartMonth) || fiscalYearStartMonth < 1 || fiscalYearStartMonth > 12) {
      throw new Error("Fiscal year start month must be 1 to 12");
    }
    if (!Number.isFinite(upgradeThreshold) || upgradeThreshold < 0 || upgradeThreshold > 100_000_000) {
      throw new Error("Upgrade threshold is out of range");
    }
    const doc = {
      legalName: clean.legalName,
      ein: clean.ein,
      street: clean.street,
      city: clean.city,
      state: clean.state,
      zip: clean.zip,
      phone: clean.phone,
      website: clean.website,
      signerName: clean.signerName,
      signerTitle: clean.signerTitle,
      replyToEmail: clean.replyToEmail,
      ackSubject: clean.ackSubject,
      ackTemplate: clean.ackTemplate,
      noGoodsText: clean.noGoodsText,
      quidProQuoText: clean.quidProQuoText,
      inKindText: clean.inKindText,
      receiptFooter: clean.receiptFooter,
      statementSubject: clean.statementSubject,
      statementTemplate: clean.statementTemplate,
      fiscalYearStartMonth,
      upgradeThreshold,
      updatedById: user._id,
      updatedAt: Date.now(),
    };
    const existing = await loadSettingsRow(ctx);
    if (existing) {
      await ctx.db.replace(existing._id, doc);
    } else {
      await ctx.db.insert("orgSettings", doc);
    }
  },
});
