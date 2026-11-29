// Giving-history math shared by the Today list, donor profiles and households.
// Pure functions: no Convex imports.

export type GiftLike = { amount: number; giftDate: string; giftType: string };

/** Fiscal year a YYYY-MM-DD date falls in, labeled by the year it ends. */
export function fiscalYearOf(isoDate: string, startMonth: number): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  if (!Number.isFinite(year) || !Number.isFinite(month)) return NaN;
  if (startMonth <= 1) return year;
  return month >= startMonth ? year + 1 : year;
}

export type GivingStats = {
  giftCount: number;
  total: number;
  firstGiftDate: string | null;
  lastGiftDate: string | null;
  lastGiftAmount: number | null;
  largestGift: number | null;
  largestGiftDate: string | null;
  yearsGiven: number[];
  consecutiveYears: number;
  byYear: { year: number; total: number; count: number }[];
};

/**
 * Lifetime stats. In-kind gifts count as gifts (dates, years given) but their
 * recorded value stays out of the dollar totals, matching the receipts.
 */
export function computeGivingStats(
  gifts: GiftLike[],
  opts: { fiscalYearStartMonth: number; currentFiscalYear: number }
): GivingStats {
  const sorted = [...gifts].sort((a, b) => a.giftDate.localeCompare(b.giftDate));
  const byYearMap = new Map<number, { total: number; count: number }>();
  let total = 0;
  let largest: GiftLike | null = null;
  for (const g of sorted) {
    const fy = fiscalYearOf(g.giftDate, opts.fiscalYearStartMonth);
    if (!Number.isFinite(fy)) continue;
    const dollars = g.giftType === "InKind" ? 0 : g.amount;
    total += dollars;
    const entry = byYearMap.get(fy) ?? { total: 0, count: 0 };
    entry.total += dollars;
    entry.count += 1;
    byYearMap.set(fy, entry);
    if (g.giftType !== "InKind" && (!largest || g.amount > largest.amount)) largest = g;
  }
  const yearsGiven = [...byYearMap.keys()].sort((a, b) => a - b);
  // Streak of consecutive fiscal years ending this year (or last year, so a
  // loyal donor is not "broken" on January 2nd).
  let consecutiveYears = 0;
  const set = new Set(yearsGiven);
  let cursor = set.has(opts.currentFiscalYear) ? opts.currentFiscalYear : opts.currentFiscalYear - 1;
  while (set.has(cursor)) {
    consecutiveYears += 1;
    cursor -= 1;
  }
  const last = sorted.length ? sorted[sorted.length - 1] : null;
  return {
    giftCount: sorted.length,
    total,
    firstGiftDate: sorted.length ? sorted[0].giftDate : null,
    lastGiftDate: last ? last.giftDate : null,
    lastGiftAmount: last ? (last.giftType === "InKind" ? null : last.amount) : null,
    largestGift: largest ? largest.amount : null,
    largestGiftDate: largest ? largest.giftDate : null,
    yearsGiven,
    consecutiveYears,
    byYear: yearsGiven.map((year) => ({ year, ...(byYearMap.get(year) ?? { total: 0, count: 0 }) })),
  };
}

/** Add whole days to a YYYY-MM-DD string (UTC math, no drift). */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(isoDate.slice(0, 10) + "T00:00:00Z");
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString().slice(0, 10);
}

export type PledgeLike = {
  totalAmount: number;
  amountPaid: number;
  startDate: string;
  frequency: "OneTime" | "Monthly" | "Quarterly" | "Annual";
  numberOfPayments: number;
};

/**
 * Where a pledge stands against its installment schedule on `today`:
 * how much should have been paid by now, how far behind it is, and when
 * the next installment falls due.
 */
export function pledgeSchedule(pledge: PledgeLike, today: string) {
  const n = Math.max(1, Math.floor(pledge.numberOfPayments || 1));
  const step = pledge.frequency === "Monthly" ? 1 : pledge.frequency === "Quarterly" ? 3 : pledge.frequency === "Annual" ? 12 : 0;
  const installment = pledge.totalAmount / n;
  let dueCount = 0;
  let nextDueDate: string | null = null;
  const start = /^\d{4}-\d{2}-\d{2}/.test(pledge.startDate) ? pledge.startDate.slice(0, 10) : today;
  for (let i = 0; i < n; i++) {
    const due = step === 0 ? start : addMonths(start, step * i);
    if (due <= today) {
      dueCount += 1;
    } else {
      nextDueDate = due;
      break;
    }
    if (step === 0) break;
  }
  if (step === 0 && start > today) nextDueDate = start;
  const expectedPaid = Math.min(pledge.totalAmount, installment * dueCount);
  const behind = Math.max(0, Math.round((expectedPaid - pledge.amountPaid) * 100) / 100);
  return { installment, expectedPaid, behind, nextDueDate };
}
