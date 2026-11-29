"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { FileText, Flame } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { formatIsoDate } from "@/lib/dates";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="truncate text-lg font-bold tabular-nums text-foreground">{value}</p>
      {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function DonorGivingSummary({ donorId }: { donorId: Id<"donors"> }) {
  const stats = useQuery(api.insights.donorStats, { donorId });
  if (stats === undefined) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (stats === null) return null;

  const fyLabel = stats.fiscalYearStartMonth === 1 ? "" : " (fiscal)";
  // Last 6 fiscal years, oldest first, for the bar strip.
  const years = Array.from({ length: 6 }, (_, i) => stats.currentFiscalYear - 5 + i);
  const totals = years.map((y) => stats.byYear.find((b) => b.year === y)?.total ?? 0);
  const max = Math.max(1, ...totals);

  return (
    <Card className="bg-card">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle className="text-base">Lifetime giving</CardTitle>
        {stats.consecutiveYears >= 2 && (
          <span className="flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
            <Flame className="h-3 w-3" />
            {stats.consecutiveYears} years in a row
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        {stats.giftCount === 0 ? (
          <p className="text-sm text-muted-foreground">No gifts yet.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Total" value={formatCurrency(stats.total)} sub={`${stats.giftCount} gift${stats.giftCount === 1 ? "" : "s"}`} />
              <Stat label="First gift" value={formatIsoDate(stats.firstGiftDate)} />
              <Stat
                label="Last gift"
                value={formatIsoDate(stats.lastGiftDate)}
                sub={stats.lastGiftAmount !== null ? formatCurrency(stats.lastGiftAmount) : "in-kind"}
              />
              <Stat
                label="Largest"
                value={stats.largestGift !== null ? formatCurrency(stats.largestGift) : "—"}
                sub={stats.largestGiftDate ? formatIsoDate(stats.largestGiftDate) : undefined}
              />
              <Stat label={`Years given${fyLabel}`} value={String(stats.yearsGiven.length)} sub={stats.yearsGiven.slice(-4).join(", ")} />
              <Stat label="Streak" value={`${stats.consecutiveYears} yr${stats.consecutiveYears === 1 ? "" : "s"}`} />
            </div>

            <div>
              <div className="flex h-16 items-end gap-1.5" aria-hidden>
                {totals.map((t, i) => (
                  <div key={years[i]} className="flex flex-1 flex-col items-center justify-end">
                    <div
                      className={t > 0 ? "w-full rounded-t bg-primary/70" : "w-full rounded-t bg-muted"}
                      style={{ height: `${Math.max(4, (t / max) * 100)}%` }}
                      title={`${years[i]}: ${formatCurrency(t)}`}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-1 flex gap-1.5">
                {years.map((y) => (
                  <span key={y} className="flex-1 text-center text-[10px] tabular-nums text-muted-foreground">
                    {String(y).slice(2)}
                  </span>
                ))}
              </div>
            </div>
          </>
        )}

        {(stats.statementYears.length > 0 || stats.pendingAcks > 0) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
            {stats.pendingAcks > 0 && (
              <Link href="/acknowledgments" className="rounded-full bg-amber-500/15 px-2.5 py-1 font-medium text-amber-300">
                {stats.pendingAcks} gift{stats.pendingAcks === 1 ? "" : "s"} to thank
              </Link>
            )}
            {stats.statementYears.slice(0, 4).map((y) => (
              <Link
                key={y}
                href={`/print/statements?year=${y}&donors=${donorId}`}
                className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-muted-foreground hover:text-foreground"
              >
                <FileText className="h-3 w-3" />
                {y} statement
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
