"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import {
  CalendarClock,
  Check,
  ChevronDown,
  Ellipsis,
  Heart,
  History,
  Mail,
  Phone,
  RotateCcw,
  Sunrise,
  TrendingUp,
  FileText,
  TriangleAlert,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { TodayItem } from "@/convex/today";
import { CultivationActivityForm } from "@/components/cultivation-activity-form";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { useActiveCampaign } from "@/hooks/use-campaign";
import { cn } from "@/lib/utils";
import { formatIsoDate, localToday } from "@/lib/dates";

type SectionKey = "firstTime" | "pendingAcks" | "pledges" | "lybunt" | "upgrades" | "sybunt";

const SECTIONS: { key: SectionKey; title: string; blurb: string; icon: React.ElementType; tag?: string }[] = [
  { key: "firstTime", title: "Thank first-time donors", blurb: "A call in the first days is the best predictor of a second gift.", icon: Heart },
  { key: "pendingAcks", title: "Gifts waiting on a thank-you", blurb: "Aim to acknowledge every gift within 48 hours.", icon: Mail },
  { key: "pledges", title: "Pledge payments due", blurb: "Overdue or coming up in the next two weeks.", icon: CalendarClock },
  { key: "lybunt", title: "Renew last year's donors", blurb: "Gave last year, nothing yet this year.", icon: RotateCcw, tag: "LYBUNT" },
  { key: "upgrades", title: "Ready for a bigger ask", blurb: "Giving is climbing, or they've made a large gift.", icon: TrendingUp },
  { key: "sybunt", title: "Win back lapsed donors", blurb: "Gave in an earlier year, not last year or this year.", icon: History, tag: "SYBUNT" },
];

type QuickType = "PhoneCall" | "Email" | "ThankYou";
const QUICK: { type: QuickType; label: string; done: string; icon: React.ElementType }[] = [
  { type: "PhoneCall", label: "Called", done: "Call logged", icon: Phone },
  { type: "Email", label: "Emailed", done: "Email logged", icon: Mail },
  { type: "ThankYou", label: "Thanked", done: "Thank-you logged", icon: Heart },
];

function money(n: number | null) {
  if (n === null) return "";
  return "$" + Math.round(n).toLocaleString("en-US");
}

function ItemRow({
  item,
  canLog,
  onLog,
  onMore,
  pendingKey,
}: {
  item: TodayItem;
  canLog: boolean;
  onLog: (item: TodayItem, type: QuickType) => void;
  onMore: (item: TodayItem) => void;
  pendingKey: string | null;
}) {
  const done = item.contactedToday;
  const tel = item.phone ? item.phone.replace(/[^0-9+]/g, "") : "";
  return (
    <li
      className={cn(
        "rounded-xl border bg-card px-3 py-3 transition-opacity",
        done ? "border-primary/30 opacity-60" : "border-border"
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
            done ? "border-primary bg-primary text-primary-foreground" : "border-border"
          )}
          aria-label={done ? "Contacted today" : "Not contacted yet"}
        >
          {done && <Check className="h-3.5 w-3.5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <Link href={`/donors/${item.donorId}`} className="truncate font-medium text-foreground hover:underline">
              {item.donorName}
            </Link>
            {item.amount !== null && (
              <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{money(item.amount)}</span>
            )}
          </div>
          <p className="text-sm text-foreground/90">{item.reason}</p>
          <p className="text-xs text-muted-foreground">
            {item.detail}
            {item.lastContactDate && !done ? ` · last contact ${formatIsoDate(item.lastContactDate)}` : ""}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 pl-9">
        {tel && (
          <a href={`tel:${tel}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1")}>
            <Phone className="h-3.5 w-3.5" />
            Call
          </a>
        )}
        {item.email && (
          <a href={`mailto:${item.email}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1")}>
            <Mail className="h-3.5 w-3.5" />
            Email
          </a>
        )}
        {item.giftId && item.key.startsWith("ack-") && (
          <Link href={`/print/letters?gifts=${item.giftId}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1")}>
            <FileText className="h-3.5 w-3.5" />
            Letter
          </Link>
        )}
        {canLog && !done && (
          <div className="ml-auto flex items-center gap-1">
            {QUICK.filter((q) => q.type !== "ThankYou" || item.suggested === "ThankYou").map((q) => {
              const Icon = q.icon;
              const busy = pendingKey === `${item.key}:${q.type}`;
              const primary = q.type === item.suggested || (item.suggested === "Meeting" && q.type === "PhoneCall");
              return (
                <button
                  key={q.type}
                  type="button"
                  disabled={pendingKey !== null}
                  onClick={() => onLog(item, q.type)}
                  className={cn(
                    buttonVariants({ variant: primary ? "default" : "secondary", size: "sm" }),
                    "gap-1"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {busy ? "…" : q.label}
                </button>
              );
            })}
            <button
              type="button"
              aria-label="Log with notes"
              onClick={() => onMore(item)}
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            >
              <Ellipsis className="h-4 w-4" />
            </button>
          </div>
        )}
        {done && <span className="ml-auto text-xs font-medium text-primary">Done today</span>}
      </div>
    </li>
  );
}

function Section({
  meta,
  total,
  items,
  canLog,
  onLog,
  onMore,
  pendingKey,
}: {
  meta: (typeof SECTIONS)[number];
  total: number;
  items: TodayItem[];
  canLog: boolean;
  onLog: (item: TodayItem, type: QuickType) => void;
  onMore: (item: TodayItem) => void;
  pendingKey: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  if (total === 0) return null;
  const Icon = meta.icon;
  const shown = expanded ? items : items.slice(0, 5);
  const remaining = items.filter((i) => !i.contactedToday).length;
  return (
    <section className="space-y-2">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground">
            {meta.title}
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              {remaining}
              {total > items.length ? ` of ${total}` : ""}
            </span>
            {meta.tag && <span className="text-[10px] font-semibold tracking-wider text-muted-foreground">{meta.tag}</span>}
          </h2>
          <p className="text-xs text-muted-foreground">{meta.blurb}</p>
        </div>
      </div>
      <ul className="space-y-2">
        {shown.map((item) => (
          <ItemRow key={item.key} item={item} canLog={canLog} onLog={onLog} onMore={onMore} pendingKey={pendingKey} />
        ))}
      </ul>
      {items.length > 5 && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex w-full items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          {expanded ? "Show fewer" : `Show all ${items.length}`}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} />
        </button>
      )}
    </section>
  );
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total ? done / total : 0;
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0" role="img" aria-label={`${done} of ${total} done`}>
      <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="6" className="text-muted" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct)}
        transform="rotate(-90 32 32)"
        className="text-primary transition-[stroke-dashoffset] duration-500"
      />
      <text x="32" y="36" textAnchor="middle" className="fill-foreground text-[13px] font-semibold">
        {done}/{total}
      </text>
    </svg>
  );
}

/** Full call list, used on the Today page. */
export function TodayList() {
  const [today] = useState(localToday);
  const data = useQuery(api.today.list, { today });
  const campaignId = useActiveCampaign();
  const createActivity = useMutation(api.cultivationActivities.create);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [formDonor, setFormDonor] = useState<Id<"donors"> | null>(null);

  const onLog = async (item: TodayItem, type: QuickType) => {
    if (!campaignId) {
      toast.error("Create a campaign first so activities have somewhere to live.");
      return;
    }
    setPendingKey(`${item.key}:${type}`);
    const label = QUICK.find((q) => q.type === type);
    try {
      await createActivity({
        campaignId,
        donorId: item.donorId,
        activityDate: today,
        activityType: type,
        description: `${label?.label ?? "Contacted"} from the Today list: ${item.reason.toLowerCase()}.`,
      });
      toast.success(`${label?.done ?? "Logged"} for ${item.donorName}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not log that");
    } finally {
      setPendingKey(null);
    }
  };

  if (data === undefined) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-xl" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (data === null) {
    return <p className="text-sm text-muted-foreground">The call list is for staff accounts.</p>;
  }

  const empty = Object.values(data.sections).every((s) => s.total === 0);
  const minutes = Math.max(5, Math.round((data.progress.total - data.progress.done) * 1.5));

  return (
    <div className="space-y-6">
      <Card className="bg-card">
        <CardContent className="flex items-center gap-4">
          <ProgressRing done={data.progress.done} total={data.progress.total} />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Sunrise className="h-4 w-4 text-primary" />
              {formatIsoDate(data.today)}
            </p>
            {empty ? (
              <p className="text-sm text-muted-foreground">Nobody needs you today. Enjoy it.</p>
            ) : data.progress.done >= data.progress.total ? (
              <p className="text-sm text-muted-foreground">You reached everyone on today&apos;s list.</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {data.progress.total - data.progress.done} people to reach · about {minutes} minutes
              </p>
            )}
            {!data.canLog && (
              <p className="mt-1 text-xs text-muted-foreground">Your role can view this list. Officers and directors log contacts.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {data.truncated && (
        <p className="flex items-center gap-1.5 text-xs text-amber-300">
          <TriangleAlert className="h-3.5 w-3.5" />
          Large database: the list is built from the most recent 5,000 gifts.
        </p>
      )}

      {SECTIONS.map((meta) => {
        const s = data.sections[meta.key];
        return (
          <Section
            key={meta.key}
            meta={meta}
            total={s.total}
            items={s.items}
            canLog={data.canLog}
            onLog={onLog}
            onMore={(item) => setFormDonor(item.donorId)}
            pendingKey={pendingKey}
          />
        );
      })}

      {campaignId && formDonor && (
        <CultivationActivityForm
          key={formDonor}
          open={formDonor !== null}
          onOpenChange={(o) => {
            if (!o) setFormDonor(null);
          }}
          campaignId={campaignId}
          preselectedDonorId={formDonor}
        />
      )}
    </div>
  );
}

/** Compact card for the dashboard. */
export function TodaySummaryCard() {
  const [today] = useState(localToday);
  const data = useQuery(api.today.list, { today });
  if (!data) return null;
  const counts = SECTIONS.map((m) => ({ meta: m, total: data.sections[m.key].total })).filter((c) => c.total > 0);
  const left = data.progress.total - data.progress.done;
  return (
    <Card className="bg-card">
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">Today&apos;s call list</p>
            <p className="text-xs text-muted-foreground">
              {left > 0 ? `${left} people to reach` : counts.length ? "Everyone reached today" : "Nothing due today"}
            </p>
          </div>
          <Link href="/today" className={buttonVariants({ size: "sm" })}>
            Open list
          </Link>
        </div>
        {counts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {counts.map(({ meta, total }) => {
              const Icon = meta.icon;
              return (
                <Link
                  key={meta.key}
                  href="/today"
                  className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <Icon className="h-3.5 w-3.5 text-primary" />
                  {meta.tag ?? meta.title}
                  <span className="font-semibold tabular-nums text-foreground">{total}</span>
                </Link>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
