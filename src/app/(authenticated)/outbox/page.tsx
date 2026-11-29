"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { TriangleAlert, CircleCheck, ChevronDown, Inbox, RotateCw } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { RoleGuard } from "@/components/role-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Status = "Queued" | "Sending" | "Sent" | "Logged" | "Failed";

const STATUS_STYLES: Record<Status, string> = {
  Queued: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  Sending: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  Sent: "border-green-500/30 bg-green-500/15 text-green-400",
  Logged: "border-border bg-muted text-muted-foreground",
  Failed: "border-red-500/30 bg-red-500/10 text-red-300",
};

const KIND_LABELS: Record<string, string> = {
  GiftAcknowledgment: "Thank-you",
  YearEndStatement: "Year-end statement",
  Other: "Email",
};

export default function OutboxPage() {
  const [status, setStatus] = useState<Status | "All">("All");
  const config = useQuery(api.outbox.config, {});
  const rows = useQuery(api.outbox.list, status === "All" ? {} : { status });
  const currentUser = useQuery(api.users.getCurrentUser, {});
  const retry = useMutation(api.outbox.retry);
  const [open, setOpen] = useState<string | null>(null);

  const canRetry = currentUser?.role === "CampaignDirector";

  const doRetry = async (id: Id<"outbox">) => {
    try {
      await retry({ outboxId: id });
      toast.success("Queued again");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not retry");
    }
  };

  return (
    <RoleGuard allowedRoles={["CampaignDirector", "DevelopmentOfficer", "DataEntry"]}>
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Outbox</h1>
          <p className="text-sm text-muted-foreground">Every email CampaignTrack has sent or prepared for donors.</p>
        </div>

        {config && (
          <div
            className={cn(
              "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
              config.configured
                ? "border-green-500/30 bg-green-500/10 text-green-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-200"
            )}
          >
            {config.configured ? (
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <p>
              {config.configured ? (
                <>Email is connected{config.from ? <> and sends from <span className="font-mono">{config.from}</span></> : null}.</>
              ) : (
                <>
                  Email isn&apos;t connected, so messages are logged here and not sent. A Campaign Director can connect
                  Resend by setting <span className="font-mono">RESEND_API_KEY</span> and{" "}
                  <span className="font-mono">EMAIL_FROM</span> on the Convex deployment.
                </>
              )}
            </p>
          </div>
        )}

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {(["All", "Sent", "Logged", "Queued", "Failed"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium",
                status === s ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"
              )}
            >
              {s}
            </button>
          ))}
        </div>

        {rows === undefined ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <Card className="bg-card">
            <CardContent className="flex flex-col items-center gap-2 py-14 text-center text-sm text-muted-foreground">
              <Inbox className="h-8 w-8" />
              Nothing here yet. Emailed thank-yous and statements show up as soon as you send them.
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => {
              const isOpen = open === r._id;
              return (
                <li key={r._id} className="rounded-xl border border-border bg-card">
                  <button
                    type="button"
                    className="flex w-full items-start gap-3 px-3 py-3 text-left"
                    onClick={() => setOpen(isOpen ? null : r._id)}
                    aria-expanded={isOpen}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className={cn("text-[10px]", STATUS_STYLES[r.status])}>
                          {r.status}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {KIND_LABELS[r.kind] ?? r.kind}
                          {r.taxYear ? ` ${r.taxYear}` : ""}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-foreground">{r.subject}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        To {r.to} · {new Date(r.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <ChevronDown className={cn("mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                  </button>
                  {isOpen && (
                    <div className="space-y-3 border-t border-border px-3 py-3">
                      {r.error && (
                        <p className="rounded-md bg-red-500/10 px-2 py-1.5 font-mono text-xs text-red-300">{r.error}</p>
                      )}
                      <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-muted/40 p-3 font-sans text-sm text-foreground">
                        {r.text}
                      </pre>
                      <div className="flex flex-wrap items-center gap-2">
                        {r.donorId && (
                          <Link href={`/donors/${r.donorId}`} className="text-xs text-primary hover:underline">
                            Open donor
                          </Link>
                        )}
                        {r.giftId && (
                          <Link href={`/print/letters?gifts=${r.giftId}`} className="text-xs text-primary hover:underline">
                            Printable letter
                          </Link>
                        )}
                        {canRetry && (r.status === "Failed" || (r.status === "Logged" && config?.configured)) && (
                          <Button size="sm" variant="outline" className="ml-auto gap-1.5" onClick={() => doRetry(r._id)}>
                            <RotateCw className="h-3.5 w-3.5" />
                            {r.status === "Logged" ? "Send now" : "Retry"}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </RoleGuard>
  );
}
