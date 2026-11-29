import { query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { canSeeDonor, donorDisplayName, getUserWithRole, isIsoDate, STAFF_ROLES } from "./lib/auth";
import { addDays, fiscalYearOf, pledgeSchedule } from "./lib/giving";
import { loadResolvedSettings } from "./orgSettings";

// The "Today" call list: who to contact today and why. Built from giving
// history, pledge schedules and recent activity. Everything is bounded; when a
// limit is hit the response says so instead of silently guessing.

const SECTION_CAP = 30;
const FIRST_GIFT_WINDOW_DAYS = 120;
const DUE_SOON_DAYS = 14;

type ActivityType = "PhoneCall" | "Email" | "ThankYou" | "Letter" | "Meeting";

export type TodayItem = {
  key: string;
  donorId: Id<"donors">;
  donorName: string;
  phone: string | null;
  email: string | null;
  reason: string;
  detail: string;
  amount: number | null;
  suggested: ActivityType;
  lastContactDate: string | null;
  contactedToday: boolean;
  giftId: Id<"gifts"> | null;
  pledgeId: Id<"pledges"> | null;
};

type Section = { total: number; items: TodayItem[] };

function money(n: number): string {
  return "$" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export const list = query({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const user = await getUserWithRole(ctx, STAFF_ROLES);
    if (!user) return null;
    const today = isIsoDate(args.today) ? args.today : new Date().toISOString().slice(0, 10);
    const settings = await loadResolvedSettings(ctx);
    const fyStart = settings.fiscalYearStartMonth;
    const fy = fiscalYearOf(today, fyStart);
    let truncated = false;

    // ---- donors in scope ----
    let donors: Doc<"donors">[];
    if (user.role === "DevelopmentOfficer") {
      donors = await ctx.db
        .query("donors")
        .withIndex("by_assignedOfficerId", (q) => q.eq("assignedOfficerId", user._id))
        .take(1000);
    } else {
      donors = await ctx.db.query("donors").take(2500);
      if (donors.length === 2500) truncated = true;
    }
    donors = donors.filter((d) => canSeeDonor(user, d));
    const donorById = new Map<string, Doc<"donors">>();
    for (const d of donors) donorById.set(d._id, d);

    // ---- gifts ----
    let gifts: Doc<"gifts">[] = await ctx.db.query("gifts").order("desc").take(5000);
    if (gifts.length === 5000) truncated = true;
    gifts = gifts.filter((g) => donorById.has(g.donorId));

    // ---- recent activity: last contact + thank-yous ----
    const activities = await ctx.db.query("cultivationActivities").order("desc").take(1500);
    const lastContact = new Map<string, string>();
    const lastThankYou = new Map<string, string>();
    for (const a of activities) {
      if (!donorById.has(a.donorId)) continue;
      const prev = lastContact.get(a.donorId);
      if (!prev || a.activityDate > prev) lastContact.set(a.donorId, a.activityDate);
      if (a.activityType === "ThankYou" || a.activityType === "PhoneCall" || a.activityType === "Letter") {
        const t = lastThankYou.get(a.donorId);
        if (!t || a.activityDate > t) lastThankYou.set(a.donorId, a.activityDate);
      }
    }

    // ---- per-donor giving by fiscal year ----
    type Agg = {
      byYear: Map<number, number>;
      firstDate: string;
      lastDate: string;
      lifetime: number;
      largest: number;
      count: number;
      firstGiftId: Id<"gifts">;
      firstGiftAmount: number;
    };
    const agg = new Map<string, Agg>();
    for (const g of gifts) {
      const year = fiscalYearOf(g.giftDate, fyStart);
      if (!Number.isFinite(year)) continue;
      const dollars = g.giftType === "InKind" ? 0 : g.amount;
      const a = agg.get(g.donorId);
      if (!a) {
        agg.set(g.donorId, {
          byYear: new Map([[year, dollars]]),
          firstDate: g.giftDate,
          lastDate: g.giftDate,
          lifetime: dollars,
          largest: dollars,
          count: 1,
          firstGiftId: g._id,
          firstGiftAmount: dollars,
        });
        continue;
      }
      a.byYear.set(year, (a.byYear.get(year) ?? 0) + dollars);
      a.lifetime += dollars;
      a.count += 1;
      if (dollars > a.largest) a.largest = dollars;
      if (g.giftDate < a.firstDate) {
        a.firstDate = g.giftDate;
        a.firstGiftId = g._id;
        a.firstGiftAmount = dollars;
      }
      if (g.giftDate > a.lastDate) a.lastDate = g.giftDate;
    }

    const base = (d: Doc<"donors">) => ({
      donorId: d._id,
      donorName: donorDisplayName(d),
      phone: d.phone ?? null,
      email: d.email ?? null,
      lastContactDate: lastContact.get(d._id) ?? null,
      contactedToday: lastContact.get(d._id) === today,
    });

    const lybunt: TodayItem[] = [];
    const sybunt: TodayItem[] = [];
    const firstTime: TodayItem[] = [];
    const upgrades: TodayItem[] = [];
    const firstGiftCutoff = addDays(today, -FIRST_GIFT_WINDOW_DAYS);

    for (const [donorId, a] of agg) {
      const d = donorById.get(donorId);
      if (!d || d.status !== "Active") continue;
      const thisYear = a.byYear.get(fy) ?? 0;
      const gaveThisYear = a.byYear.has(fy);
      const gaveLastYear = a.byYear.has(fy - 1);
      const lastYear = a.byYear.get(fy - 1) ?? 0;
      const twoAgo = a.byYear.get(fy - 2) ?? 0;
      const threeAgo = a.byYear.get(fy - 3) ?? 0;

      if (gaveLastYear && !gaveThisYear) {
        lybunt.push({
          ...base(d),
          key: `lybunt-${donorId}`,
          reason: "Gave last year, not yet this year",
          detail: `${money(lastYear)} in FY${fy - 1} · last gift ${a.lastDate}`,
          amount: lastYear,
          suggested: "PhoneCall",
          giftId: null,
          pledgeId: null,
        });
      } else if (!gaveThisYear && !gaveLastYear) {
        sybunt.push({
          ...base(d),
          key: `sybunt-${donorId}`,
          reason: "Lapsed: gave before, not last year or this year",
          detail: `${money(a.lifetime)} lifetime · last gift ${a.lastDate}`,
          amount: a.lifetime,
          suggested: "PhoneCall",
          giftId: null,
          pledgeId: null,
        });
      }

      const thanked = (lastThankYou.get(donorId) ?? "") >= a.firstDate;
      if (a.firstDate >= firstGiftCutoff && !thanked) {
        firstTime.push({
          ...base(d),
          key: `first-${donorId}`,
          reason: "First-time donor, not thanked yet",
          detail: `First gift ${a.firstDate}${a.firstGiftAmount ? ` · ${money(a.firstGiftAmount)}` : ""}`,
          amount: a.firstGiftAmount || null,
          suggested: "ThankYou",
          giftId: a.firstGiftId,
          pledgeId: null,
        });
      }

      const rising = lastYear > twoAgo && twoAgo > threeAgo;
      const bigGiver =
        a.largest >= settings.upgradeThreshold &&
        (d.donorTier === "Annual" || d.donorTier === "Mid" || d.donorTier === "Prospect");
      if (rising || bigGiver) {
        upgrades.push({
          ...base(d),
          key: `upgrade-${donorId}`,
          reason: rising ? "Giving has grown two years running" : `Largest gift over ${money(settings.upgradeThreshold)}`,
          detail: rising
            ? `${money(twoAgo)} → ${money(lastYear)}${gaveThisYear ? ` · ${money(thisYear)} so far this year` : ""}`
            : `Largest gift ${money(a.largest)} · tier ${d.donorTier}`,
          amount: rising ? lastYear : a.largest,
          suggested: "Meeting",
          giftId: null,
          pledgeId: null,
        });
      }
    }

    // ---- pledges ----
    const pledgeRows = [
      ...(await ctx.db.query("pledges").withIndex("by_status", (q) => q.eq("status", "Delinquent")).take(300)),
      ...(await ctx.db.query("pledges").withIndex("by_status", (q) => q.eq("status", "Active")).take(700)),
    ];
    const dueSoonCutoff = addDays(today, DUE_SOON_DAYS);
    const pledges: (TodayItem & { sortKey: string })[] = [];
    for (const p of pledgeRows) {
      const d = donorById.get(p.donorId);
      if (!d) continue;
      const s = pledgeSchedule(p, today);
      if (s.behind > 0) {
        pledges.push({
          ...base(d),
          key: `pledge-${p._id}`,
          reason: p.status === "Delinquent" ? "Pledge marked delinquent" : "Pledge installment overdue",
          detail: `${money(s.behind)} behind schedule · ${money(p.amountRemaining)} remaining of ${money(p.totalAmount)}`,
          amount: s.behind,
          suggested: "PhoneCall",
          giftId: null,
          pledgeId: p._id,
          sortKey: "0",
        });
      } else if (s.nextDueDate && s.nextDueDate <= dueSoonCutoff) {
        pledges.push({
          ...base(d),
          key: `pledge-${p._id}`,
          reason: "Pledge installment due soon",
          detail: `${money(s.installment)} due ${s.nextDueDate} · ${money(p.amountRemaining)} remaining`,
          amount: s.installment,
          suggested: "Email",
          giftId: null,
          pledgeId: p._id,
          sortKey: "1" + s.nextDueDate,
        });
      }
    }

    // ---- gifts waiting on an acknowledgment ----
    const pendingGifts = (
      await ctx.db
        .query("gifts")
        .withIndex("by_acknowledgmentStatus", (q) => q.eq("acknowledgmentStatus", "Pending"))
        .take(500)
    ).filter((g) => donorById.has(g.donorId));
    const pendingAcks: TodayItem[] = pendingGifts
      .sort((a, b) => a.giftDate.localeCompare(b.giftDate))
      .map((g) => {
        const d = donorById.get(g.donorId)!;
        const waiting = Math.max(0, Math.floor((Date.now() - g._creationTime) / 86_400_000));
        return {
          ...base(d),
          key: `ack-${g._id}`,
          reason: waiting >= 2 ? `Gift waiting ${waiting} days for a thank-you` : "New gift to acknowledge",
          detail: `${g.giftType === "InKind" ? g.inKindDescription ?? "In-kind gift" : money(g.amount)} · ${g.giftDate}`,
          amount: g.giftType === "InKind" ? null : g.amount,
          suggested: "ThankYou" as ActivityType,
          giftId: g._id,
          pledgeId: null,
        };
      });

    const finish = (items: TodayItem[], sort: (a: TodayItem, b: TodayItem) => number): Section => {
      const sorted = [...items].sort((a, b) => {
        // Not-yet-contacted first, then by the section's own order.
        if (a.contactedToday !== b.contactedToday) return a.contactedToday ? 1 : -1;
        return sort(a, b);
      });
      return { total: items.length, items: sorted.slice(0, SECTION_CAP) };
    };
    const byAmount = (a: TodayItem, b: TodayItem) => (b.amount ?? 0) - (a.amount ?? 0);

    const sections = {
      firstTime: finish(firstTime, byAmount),
      pendingAcks: finish(pendingAcks, () => 0),
      pledges: finish(
        pledges.sort((a, b) => a.sortKey.localeCompare(b.sortKey)).map(({ sortKey: _s, ...rest }) => rest),
        () => 0
      ),
      lybunt: finish(lybunt, byAmount),
      upgrades: finish(upgrades, byAmount),
      sybunt: finish(sybunt, byAmount),
    };

    const all = Object.values(sections).flatMap((s) => s.items);
    const doneToday = new Set(all.filter((i) => i.contactedToday).map((i) => i.donorId)).size;
    const uniqueDonors = new Set(all.map((i) => i.donorId)).size;

    return {
      today,
      fiscalYear: fy,
      fiscalYearStartMonth: fyStart,
      canLog: user.role === "CampaignDirector" || user.role === "DevelopmentOfficer",
      truncated,
      sections,
      progress: { done: doneToday, total: uniqueDonors },
    };
  },
});
