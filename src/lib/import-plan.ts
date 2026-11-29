// Turns parsed CSV rows + a column mapping into import plans: cleaned donor
// and gift drafts, per-row errors, and in-file duplicate grouping.

import { nameKey, normalizeEmail, normalizeStreet, normalizeZip } from "@/convex/lib/dedupe";
import {
  looksLikeEmail,
  parseAmount,
  parseDate,
  parseDonorType,
  parseGiftType,
  splitFullName,
  type DonorType,
  type GiftType,
  type TargetField,
} from "@/lib/import-mapping";

export type DonorDraft = {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  street?: string;
  city?: string;
  state?: string;
  zip?: string;
  organizationName?: string;
  donorType?: DonorType;
  externalId?: string;
  notes?: string;
};

export type GiftDraft = {
  amount: number;
  giftDate: string;
  giftType: GiftType;
  checkNumber?: string;
  designation?: string;
  inKindDescription?: string;
};

export type RowPlan = {
  index: number;
  /** 1-based data row, as people count rows in a spreadsheet (header excluded). */
  row: number;
  donor: DonorDraft;
  gift: GiftDraft | null;
  errors: string[];
  warnings: string[];
  groupKey: string;
  /** Index of the first row in this file for the same donor. */
  primaryIndex: number;
};

function opt(v: string | undefined): string | undefined {
  const t = (v ?? "").trim();
  return t ? t : undefined;
}

export function buildPlans(
  rows: string[][],
  mapping: TargetField[],
  opts: { importGifts: boolean; today: string }
): RowPlan[] {
  const col = (field: TargetField) => mapping.indexOf(field);
  const idx = {
    fullName: col("fullName"),
    firstName: col("firstName"),
    lastName: col("lastName"),
    organizationName: col("organizationName"),
    email: col("email"),
    phone: col("phone"),
    street: col("street"),
    street2: col("street2"),
    city: col("city"),
    state: col("state"),
    zip: col("zip"),
    donorType: col("donorType"),
    externalId: col("externalId"),
    notes: col("notes"),
    giftAmount: col("giftAmount"),
    giftDate: col("giftDate"),
    giftType: col("giftType"),
    checkNumber: col("checkNumber"),
    designation: col("designation"),
    inKindDescription: col("inKindDescription"),
  };
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");

  const plans: RowPlan[] = rows.map((r, index) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    let firstName = get(r, idx.firstName);
    let lastName = get(r, idx.lastName);
    if (!firstName && !lastName && idx.fullName >= 0) {
      const split = splitFullName(get(r, idx.fullName));
      firstName = split.firstName;
      lastName = split.lastName;
    }
    const organizationName = opt(get(r, idx.organizationName));
    if (!firstName && !lastName && !organizationName) errors.push("No name or organization");

    let email = opt(get(r, idx.email));
    if (email && !looksLikeEmail(email)) {
      warnings.push(`Email "${email.slice(0, 60)}" doesn't look valid and will be left off`);
      email = undefined;
    }
    const street1 = get(r, idx.street);
    const street2 = get(r, idx.street2);
    const street = opt([street1, street2].filter(Boolean).join(", "));
    const typeRaw = get(r, idx.donorType);
    const orgOnly = Boolean(organizationName && !firstName && !lastName);

    const donor: DonorDraft = {
      firstName: firstName.slice(0, 100),
      lastName: lastName.slice(0, 100),
      email: email?.toLowerCase(),
      phone: opt(get(r, idx.phone))?.slice(0, 40),
      street: street?.slice(0, 200),
      city: opt(get(r, idx.city))?.slice(0, 100),
      state: opt(get(r, idx.state))?.slice(0, 50),
      zip: opt(get(r, idx.zip))?.slice(0, 20),
      organizationName: organizationName?.slice(0, 200),
      donorType: typeRaw || orgOnly ? parseDonorType(typeRaw, orgOnly) : undefined,
      externalId: opt(get(r, idx.externalId))?.slice(0, 100),
      notes: opt(get(r, idx.notes))?.slice(0, 4000),
    };

    let gift: GiftDraft | null = null;
    if (opts.importGifts && idx.giftAmount >= 0) {
      const amountRaw = get(r, idx.giftAmount);
      if (amountRaw) {
        const amount = parseAmount(amountRaw);
        const dateRaw = get(r, idx.giftDate);
        const giftDate = parseDate(dateRaw);
        if (amount === null) errors.push(`Gift amount "${amountRaw.slice(0, 30)}" isn't a number`);
        else if (amount <= 0) warnings.push("Zero or negative amount (refund?): gift skipped");
        else if (amount > 1_000_000_000) errors.push("Gift amount is too large");
        if (!dateRaw) errors.push("Gift has no date");
        else if (!giftDate) errors.push(`Gift date "${dateRaw.slice(0, 30)}" isn't a date we can read`);
        else if (giftDate > opts.today) errors.push("Gift date is in the future");
        if (amount !== null && amount > 0 && giftDate && giftDate <= opts.today) {
          const checkNumber = opt(get(r, idx.checkNumber));
          const giftType = parseGiftType(get(r, idx.giftType), Boolean(checkNumber));
          gift = {
            amount: Math.round(amount * 100) / 100,
            giftDate,
            giftType,
            checkNumber: checkNumber?.slice(0, 50),
            designation: opt(get(r, idx.designation))?.slice(0, 200),
            inKindDescription: giftType === "InKind" ? opt(get(r, idx.inKindDescription))?.slice(0, 500) : undefined,
          };
        }
      }
    }

    const e = normalizeEmail(donor.email);
    const nk = nameKey(donor.firstName, donor.lastName);
    const place = normalizeZip(donor.zip) || normalizeStreet(donor.street);
    let groupKey = `u:${index}`;
    if (donor.externalId) groupKey = `x:${donor.externalId.toLowerCase()}`;
    else if (e) groupKey = `e:${e}`;
    else if (nk !== "|" && place) groupKey = `n:${nk}|${place}`;
    else if (nk === "|" && donor.organizationName) groupKey = `o:${donor.organizationName.toLowerCase()}`;

    return { index, row: index + 1, donor, gift, errors, warnings, groupKey, primaryIndex: index };
  });

  // Same donor several times in one file (gift exports do this): later rows
  // fold into the first, so their gifts land on one donor.
  const firstByKey = new Map<string, number>();
  for (const p of plans) {
    if (p.errors.length) continue;
    const seen = firstByKey.get(p.groupKey);
    if (seen === undefined) firstByKey.set(p.groupKey, p.index);
    else p.primaryIndex = seen;
  }
  return plans;
}

/** Fill gaps in the primary donor from later rows of the same donor. */
export function mergeDraftInto(target: DonorDraft, extra: DonorDraft): DonorDraft {
  const out = { ...target };
  const keys: (keyof DonorDraft)[] = ["email", "phone", "street", "city", "state", "zip", "organizationName", "externalId", "notes"];
  for (const k of keys) {
    if (!out[k] && extra[k]) (out as Record<string, unknown>)[k] = extra[k];
  }
  return out;
}
