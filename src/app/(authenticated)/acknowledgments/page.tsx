"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import {
  TriangleAlert,
  CircleCheck,
  Clock,
  FileText,
  Mail,
  MailX,
  Printer,
  Sparkles,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RoleGuard } from "@/components/role-guard";
import { cn, formatCurrency } from "@/lib/utils";
import { formatIsoDate, localToday } from "@/lib/dates";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;
type Filter = "all" | "email" | "noemail";

const STAFF = ["CampaignDirector", "DevelopmentOfficer", "DataEntry"];

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function FilterChips({ value, onChange, counts }: { value: Filter; onChange: (f: Filter) => void; counts: Record<Filter, number> }) {
  const opts: { v: Filter; label: string }[] = [
    { v: "all", label: "All" },
    { v: "email", label: "Has email" },
    { v: "noemail", label: "Needs mail" },
  ];
  return (
    <div className="flex gap-1.5 overflow-x-auto">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          onClick={() => onChange(o.v)}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            value === o.v
              ? "border-primary bg-primary/15 text-primary"
              : "border-border text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label} <span className="tabular-nums opacity-70">{counts[o.v]}</span>
        </button>
      ))}
    </div>
  );
}

function EmailBanner({ configured }: { configured: boolean }) {
  if (configured) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        Email isn&apos;t connected yet, so &quot;Email&quot; records each letter in the{" "}
        <Link href="/outbox" className="underline">
          Outbox
        </Link>{" "}
        instead of sending it. Printing works now.
      </p>
    </div>
  );
}

// ---------------- Thank-you queue ----------------

function QueueTab() {
  const data = useQuery(api.acknowledgments.pending, {});
  const complete = useMutation(api.acknowledgments.complete);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<"Email" | "Print" | null>(null);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const visible = rows.filter((r) => (filter === "all" ? true : filter === "email" ? r.hasEmail : !r.hasEmail));
  const counts: Record<Filter, number> = {
    all: rows.length,
    email: rows.filter((r) => r.hasEmail).length,
    noemail: rows.filter((r) => !r.hasEmail).length,
  };
  const selectedRows = rows.filter((r) => selected.has(r.giftId));
  const selectedIds = selectedRows.map((r) => r.giftId);
  const selectedWithEmail = selectedRows.filter((r) => r.hasEmail).length;
  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.giftId));
  const overdue = rows.filter((r) => r.daysWaiting >= 2).length;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach((r) => next.delete(r.giftId));
      else visible.forEach((r) => next.add(r.giftId));
      return next;
    });

  const run = async (method: "Email" | "Print") => {
    if (!selectedIds.length) return;
    setBusy(method);
    const today = localToday();
    try {
      let marked = 0;
      let logged = false;
      const noEmail: string[] = [];
      for (const part of chunk(selectedIds, 100)) {
        const res = await complete({ giftIds: part as Id<"gifts">[], method, today });
        marked += res.marked;
        logged = res.emailDelivery === "logged";
        noEmail.push(...res.skippedNoEmail.map((s) => s.donorName));
      }
      if (method === "Email") {
        toast.success(`${marked} thank-you${marked === 1 ? "" : "s"} ${logged ? "logged to the Outbox" : "emailed"}`);
        if (noEmail.length) {
          toast.warning(`${noEmail.length} without email stayed in the queue: ${noEmail.slice(0, 3).join(", ")}${noEmail.length > 3 ? "…" : ""}`);
        }
      } else {
        toast.success(`${marked} marked as sent`);
      }
      setSelected(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  if (data === undefined) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (data === null) return null;

  const printHref = `/print/letters?gifts=${selectedIds.slice(0, 100).join(",")}`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Card size="sm" className="bg-card">
          <CardContent>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Waiting</p>
            <p className="text-2xl font-bold tabular-nums text-foreground">{rows.length}</p>
          </CardContent>
        </Card>
        <Card size="sm" className="bg-card">
          <CardContent>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Over 48 hrs</p>
            <p className={cn("text-2xl font-bold tabular-nums", overdue ? "text-amber-400" : "text-foreground")}>{overdue}</p>
          </CardContent>
        </Card>
        <Card size="sm" className="bg-card">
          <CardContent>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Can email</p>
            <p className="text-2xl font-bold tabular-nums text-foreground">{counts.email}</p>
          </CardContent>
        </Card>
      </div>

      <EmailBanner configured={data.emailConfigured} />

      {rows.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
            <Sparkles className="h-8 w-8 text-primary" />
            <p className="font-medium text-foreground">Every gift has been thanked.</p>
            <p className="text-sm text-muted-foreground">New gifts land here the moment they&apos;re recorded.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={allVisibleSelected} onChange={toggleAll} />
              Select all {visible.length}
            </label>
            <FilterChips value={filter} onChange={setFilter} counts={counts} />
          </div>

          <ul className="space-y-2">
            {visible.map((r) => {
              const isSel = selected.has(r.giftId);
              return (
                <li key={r.giftId}>
                  <div
                    className={cn(
                      "flex items-center gap-3 rounded-xl border bg-card px-3 py-3 transition-colors",
                      isSel ? "border-primary/60 bg-primary/5" : "border-border"
                    )}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.donorName}`}
                      className="h-5 w-5 shrink-0 accent-primary"
                      checked={isSel}
                      onChange={() => toggle(r.giftId)}
                    />
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => toggle(r.giftId)}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate font-medium text-foreground">{r.donorName}</p>
                        <p className="shrink-0 font-semibold tabular-nums text-foreground">
                          {r.giftType === "InKind" ? "In-kind" : formatCurrency(r.amount)}
                        </p>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span>{formatIsoDate(r.giftDate)}</span>
                        {r.campaignName && <span className="truncate">· {r.campaignName}</span>}
                        {r.giftType === "InKind" && r.inKindDescription && <span className="truncate">· {r.inKindDescription}</span>}
                        {r.goodsServicesValue ? <span>· goods/services {formatCurrency(r.goodsServicesValue)}</span> : null}
                      </div>
                    </button>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {r.daysWaiting >= 2 ? (
                        <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-300">
                          <Clock className="h-3 w-3" />
                          {r.daysWaiting}d
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">New</Badge>
                      )}
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        {r.hasEmail ? (
                          <Mail className="h-3.5 w-3.5" aria-label="Has email" />
                        ) : (
                          <MailX className="h-3.5 w-3.5 text-amber-400" aria-label="No email" />
                        )}
                        <Link
                          href={`/print/letters?gifts=${r.giftId}`}
                          className="text-xs text-primary hover:underline"
                          aria-label={`Preview letter for ${r.donorName}`}
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </Link>
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {selectedIds.length > 0 && (
        <div className="sticky bottom-0 z-30 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2">
            <p className="mr-auto text-sm text-foreground">
              <span className="font-semibold tabular-nums">{selectedIds.length}</span> selected
              {selectedIds.length > 100 && <span className="text-xs text-muted-foreground"> (preview shows the first 100)</span>}
            </p>
            <Link href={printHref} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "gap-1.5")}>
              <Printer className="h-4 w-4" />
              Preview &amp; print
            </Link>
            <Button
              size="lg"
              variant="outline"
              className="gap-1.5"
              disabled={busy !== null}
              onClick={() => run("Print")}
            >
              <CircleCheck className="h-4 w-4" />
              Mark sent
            </Button>
            <Button size="lg" className="gap-1.5" disabled={busy !== null || selectedWithEmail === 0} onClick={() => run("Email")}>
              <Mail className="h-4 w-4" />
              {busy === "Email" ? "Sending…" : `Email ${selectedWithEmail}`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Year-end statements ----------------

function defaultStatementYear(): number {
  const now = new Date();
  // Statements go out in January for the year that just ended.
  return now.getMonth() <= 3 ? now.getFullYear() - 1 : now.getFullYear();
}

function StatementsTab() {
  const [year, setYear] = useState<number>(defaultStatementYear);
  const data = useQuery(api.statements.donorsForYear, { year });
  const emailBatch = useMutation(api.statements.emailBatch);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);

  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 7 }, (_, i) => thisYear - i);
  const rows = data?.rows ?? [];
  const visible = rows.filter((r) => (filter === "all" ? true : filter === "email" ? r.hasEmail : !r.hasEmail));
  const counts: Record<Filter, number> = {
    all: rows.length,
    email: rows.filter((r) => r.hasEmail).length,
    noemail: rows.filter((r) => !r.hasEmail).length,
  };
  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.donorId));
  const selectedRows = rows.filter((r) => selected.has(r.donorId));
  const selectedEmail = selectedRows.filter((r) => r.hasEmail);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach((r) => next.delete(r.donorId));
      else visible.forEach((r) => next.add(r.donorId));
      return next;
    });

  const printHref =
    selectedRows.length > 0
      ? `/print/statements?year=${year}&donors=${selectedRows.slice(0, 200).map((r) => r.donorId).join(",")}`
      : `/print/statements?year=${year}`;

  const email = async () => {
    if (!selectedEmail.length) return;
    setBusy(true);
    try {
      let queued = 0;
      let logged = false;
      for (const part of chunk(selectedEmail.map((r) => r.donorId), 100)) {
        const res = await emailBatch({ year, donorIds: part as Id<"donors">[], today: localToday() });
        queued += res.queued;
        logged = res.emailDelivery === "logged";
      }
      toast.success(`${queued} statement${queued === 1 ? "" : "s"} ${logged ? "logged to the Outbox" : "emailed"}`);
      const noEmail = selectedRows.length - selectedEmail.length;
      if (noEmail > 0) toast.info(`${noEmail} donor${noEmail === 1 ? " has" : "s have"} no email. Print those.`);
      setSelected(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send statements");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Tax year
          <select
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setSelected(new Set());
            }}
            className="h-9 rounded-lg border border-input bg-input/30 px-3 text-sm text-foreground"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        {data && (
          <p className="pb-2 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{data.totals.donors}</span> donors gave{" "}
            <span className="font-semibold text-foreground tabular-nums">{formatCurrency(data.totals.amount)}</span> in {year}
          </p>
        )}
      </div>

      {data && <EmailBanner configured={data.emailConfigured} />}
      {data?.truncated && (
        <p className="text-xs text-amber-300">This year has more than 5,000 gifts; the list may be incomplete.</p>
      )}

      {data === undefined ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : data === null ? null : rows.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="py-14 text-center text-sm text-muted-foreground">No gifts recorded in {year}.</CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={allVisibleSelected} onChange={toggleAll} />
              Select all {visible.length}
            </label>
            <FilterChips value={filter} onChange={setFilter} counts={counts} />
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {visible.map((r) => (
              <li key={r.donorId} className="flex items-center gap-3 px-3 py-3">
                <input
                  type="checkbox"
                  aria-label={`Select ${r.donorName}`}
                  className="h-5 w-5 shrink-0 accent-primary"
                  checked={selected.has(r.donorId)}
                  onChange={() => toggle(r.donorId)}
                />
                <div className="min-w-0 flex-1">
                  <Link href={`/donors/${r.donorId}`} className="truncate font-medium text-foreground hover:underline">
                    {r.donorName}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {r.giftCount} gift{r.giftCount === 1 ? "" : "s"}
                    {r.inKindCount ? ` · ${r.inKindCount} in-kind` : ""}
                    {r.emailedAt ? ` · emailed ${new Date(r.emailedAt).toLocaleDateString()}` : ""}
                    {!r.hasEmail && !r.hasAddress ? " · no email or address" : ""}
                  </p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums text-foreground">{formatCurrency(r.total)}</p>
                <Link
                  href={`/print/statements?year=${year}&donors=${r.donorId}`}
                  className="shrink-0 text-primary"
                  aria-label={`Statement for ${r.donorName}`}
                >
                  <FileText className="h-4 w-4" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {data && rows.length > 0 && (
        <div className="sticky bottom-0 z-30 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2">
            <p className="mr-auto text-sm text-foreground">
              {selectedRows.length ? (
                <>
                  <span className="font-semibold tabular-nums">{selectedRows.length}</span> selected
                </>
              ) : (
                <span className="text-muted-foreground">Nothing selected: print covers everyone</span>
              )}
            </p>
            <Link href={printHref} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "gap-1.5")}>
              <Printer className="h-4 w-4" />
              {selectedRows.length ? "Print selected" : "Print all"}
            </Link>
            <Button size="lg" className="gap-1.5" disabled={busy || selectedEmail.length === 0} onClick={email}>
              <Mail className="h-4 w-4" />
              {busy ? "Sending…" : `Email ${selectedEmail.length}`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AcknowledgmentsPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = use(searchParams);
  const initialTab = sp.tab === "statements" ? "statements" : "queue";
  return (
    <RoleGuard allowedRoles={STAFF}>
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Acknowledgments</h1>
          <p className="text-sm text-muted-foreground">
            Thank every gift, and send year-end giving statements, in a few taps.
          </p>
        </div>
        <Tabs defaultValue={initialTab} className="w-full">
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="queue">Thank-you queue</TabsTrigger>
            <TabsTrigger value="statements">Year-end statements</TabsTrigger>
          </TabsList>
          <TabsContent value="queue" className="mt-4">
            <QueueTab />
          </TabsContent>
          <TabsContent value="statements" className="mt-4">
            <StatementsTab />
          </TabsContent>
        </Tabs>
      </div>
    </RoleGuard>
  );
}
