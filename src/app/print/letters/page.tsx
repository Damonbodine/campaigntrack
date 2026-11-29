"use client";

import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { CircleCheck, Mail, TriangleAlert } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LetterSheet } from "@/components/letter-sheet";
import { PrintToolbar } from "@/components/print-toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { localToday } from "@/lib/dates";
import Link from "next/link";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

function parseIds(raw: string | string[] | undefined): Id<"gifts">[] {
  const joined = Array.isArray(raw) ? raw.join(",") : raw ?? "";
  return joined
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-z0-9]{10,64}$/i.test(s))
    .slice(0, 100) as Id<"gifts">[];
}

function GoodsServicesEditor({
  giftId,
  amount,
  value,
  description,
}: {
  giftId: Id<"gifts">;
  amount: number;
  value: number | null;
  description: string | null;
}) {
  const save = useMutation(api.acknowledgments.setGoodsServices);
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(value ? String(value) : "");
  const [d, setD] = useState(description ?? "");
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-primary underline-offset-4 hover:underline"
      >
        {value ? "Edit goods/services received" : "Donor received goods or services? (event tickets, a gift)"}
      </button>
    );
  }
  const submit = async () => {
    const num = v.trim() === "" ? 0 : Number(v);
    if (!Number.isFinite(num) || num < 0 || num > amount) {
      toast.error("Enter a value between 0 and the gift amount");
      return;
    }
    setBusy(true);
    try {
      await save({
        giftId,
        goodsServicesValue: num > 0 ? num : undefined,
        goodsServicesDescription: num > 0 ? d : undefined,
      });
      toast.success(num > 0 ? "Disclosure added to the letter" : "Disclosure removed");
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
      <label className="grid gap-1 text-xs text-muted-foreground">
        Fair market value
        <Input inputMode="decimal" placeholder="0.00" value={v} onChange={(e) => setV(e.target.value)} />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        What they received
        <Input placeholder="Two gala dinner tickets" value={d} onChange={(e) => setD(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <Button size="sm" onClick={submit} disabled={busy}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export default function PrintLettersPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = use(searchParams);
  const giftIds = parseIds(sp.gifts);
  const [today] = useState(localToday);
  const data = useQuery(api.acknowledgments.letters, giftIds.length ? { giftIds, today } : "skip");
  const complete = useMutation(api.acknowledgments.complete);
  const [busy, setBusy] = useState<"Print" | "Email" | null>(null);

  const pendingIds = (data?.letters ?? [])
    .filter((l) => l.acknowledgmentStatus !== "Sent")
    .map((l) => l.giftId);
  const emailable = (data?.letters ?? []).filter((l) => l.acknowledgmentStatus !== "Sent" && l.hasEmail).length;

  const finish = async (method: "Print" | "Email") => {
    if (pendingIds.length === 0) return;
    setBusy(method);
    try {
      const res = await complete({ giftIds: pendingIds, method, today });
      if (method === "Email") {
        const verb = res.emailDelivery === "logged" ? "logged to the Outbox (email is not set up yet)" : "sent";
        toast.success(`${res.marked} letter${res.marked === 1 ? "" : "s"} ${verb}`);
        if (res.skippedNoEmail.length) {
          toast.warning(
            `${res.skippedNoEmail.length} donor${res.skippedNoEmail.length === 1 ? " has" : "s have"} no email: ${res.skippedNoEmail
              .slice(0, 3)
              .map((s) => s.donorName)
              .join(", ")}${res.skippedNoEmail.length > 3 ? "…" : ""}. Print and mail those.`
          );
        }
      } else {
        toast.success(`Marked ${res.marked} letter${res.marked === 1 ? "" : "s"} as sent`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  if (giftIds.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-neutral-300">
        <div className="space-y-3">
          <p>No gifts selected.</p>
          <Link href="/acknowledgments" className="text-primary underline">
            Go to Acknowledgments
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <PrintToolbar
        backHref="/acknowledgments"
        backLabel="Acknowledgments"
        title={data ? `${data.letters.length} acknowledgment letter${data.letters.length === 1 ? "" : "s"}` : "Loading letters…"}
        subtitle={
          data
            ? pendingIds.length
              ? `${pendingIds.length} still pending · ${emailable} can be emailed`
              : "All marked as sent"
            : undefined
        }
        canPrint={Boolean(data && data.letters.length)}
      >
        {pendingIds.length > 0 && (
          <>
            <Button size="sm" variant="outline" disabled={busy !== null || emailable === 0} onClick={() => finish("Email")} className="gap-1.5">
              <Mail className="h-4 w-4" />
              Email {emailable}
            </Button>
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => finish("Print")} className="gap-1.5">
              <CircleCheck className="h-4 w-4" />
              Mark {pendingIds.length} sent
            </Button>
          </>
        )}
      </PrintToolbar>

      {data && !data.settingsConfigured && (
        <div className="mx-auto mt-4 flex max-w-[8.5in] items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 print:hidden">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Your organization&apos;s legal name and signer aren&apos;t set yet, so the letterhead is a placeholder.{" "}
            <Link href="/settings" className="underline">
              Add them in Settings
            </Link>
            .
          </p>
        </div>
      )}

      <main className="mx-auto max-w-5xl space-y-6 px-2 py-6 sm:px-4 print:space-y-0 print:p-0">
        {data === undefined && (
          <div className="mx-auto h-[11in] max-w-[8.5in] animate-pulse rounded-sm bg-neutral-700" />
        )}
        {data === null && (
          <p className="text-center text-sm text-neutral-300">You don&apos;t have access to these letters.</p>
        )}
        {data?.letters.map((l, i) => (
          <section key={l.giftId} className="space-y-2 print:space-y-0">
            <div className="mx-auto flex max-w-[8.5in] flex-wrap items-center gap-2 rounded-lg bg-background px-3 py-2 text-sm print:hidden">
              <span className="font-medium text-foreground">{l.donorName}</span>
              <Badge variant="outline" className="text-xs">
                {l.acknowledgmentStatus === "Sent"
                  ? `Sent${l.acknowledgmentMethod ? ` by ${l.acknowledgmentMethod.toLowerCase()}` : ""}${l.acknowledgmentDate ? ` ${l.acknowledgmentDate}` : ""}`
                  : "Pending"}
              </Badge>
              {!l.hasEmail && <span className="text-xs text-muted-foreground">No email on file</span>}
              {l.giftType !== "InKind" && (
                <div className="w-full pt-1">
                  <GoodsServicesEditor
                    giftId={l.giftId}
                    amount={l.amount}
                    value={l.goodsServicesValue}
                    description={l.goodsServicesDescription}
                  />
                </div>
              )}
            </div>
            <LetterSheet letter={l.letter} breakAfter={i < data.letters.length - 1} />
          </section>
        ))}
      </main>
    </>
  );
}
