"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { TriangleAlert, Mail } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LetterSheet } from "@/components/letter-sheet";
import { PrintToolbar } from "@/components/print-toolbar";
import { Button } from "@/components/ui/button";
import { localToday } from "@/lib/dates";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] ?? "" : v ?? "";
}

export default function PrintStatementsPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = use(searchParams);
  const parsedYear = Number(first(sp.year));
  const year = Number.isInteger(parsedYear) && parsedYear >= 1990 && parsedYear <= 2100 ? parsedYear : new Date().getFullYear() - 1;
  const rawDonors = first(sp.donors);
  const donorIds = rawDonors
    ? (rawDonors
        .split(",")
        .map((s) => s.trim())
        .filter((s) => /^[a-z0-9]{10,64}$/i.test(s))
        .slice(0, 200) as Id<"donors">[])
    : undefined;
  const [today] = useState(localToday);
  const data = useQuery(api.statements.build, { year, donorIds, today });
  const emailBatch = useMutation(api.statements.emailBatch);
  const [busy, setBusy] = useState(false);

  const emailable = (data?.statements ?? []).filter((s) => s.hasEmail).map((s) => s.donorId);

  const sendEmails = async () => {
    if (!emailable.length) return;
    setBusy(true);
    try {
      let queued = 0;
      let logged = false;
      for (let i = 0; i < emailable.length; i += 100) {
        const res = await emailBatch({ year, donorIds: emailable.slice(i, i + 100), today });
        queued += res.queued;
        logged = res.emailDelivery === "logged";
      }
      toast.success(
        logged
          ? `${queued} statement${queued === 1 ? "" : "s"} logged to the Outbox (email is not set up yet)`
          : `${queued} statement${queued === 1 ? "" : "s"} on the way`
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send statements");
    } finally {
      setBusy(false);
    }
  };

  const count = data?.statements.length ?? 0;

  return (
    <>
      <PrintToolbar
        backHref="/acknowledgments?tab=statements"
        backLabel="Statements"
        title={data ? `${year} giving statements · ${count} donor${count === 1 ? "" : "s"}` : "Loading statements…"}
        subtitle={data ? `${emailable.length} with email · ${count - emailable.length} to mail` : undefined}
        canPrint={count > 0}
      >
        {emailable.length > 0 && (
          <Button size="sm" variant="outline" onClick={sendEmails} disabled={busy} className="gap-1.5">
            <Mail className="h-4 w-4" />
            Email {emailable.length}
          </Button>
        )}
      </PrintToolbar>

      {data && (!data.settingsConfigured || data.truncated) && (
        <div className="mx-auto mt-4 max-w-[8.5in] space-y-2 print:hidden">
          {!data.settingsConfigured && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Add your legal name and signer in{" "}
                <Link href="/settings" className="underline">
                  Settings
                </Link>{" "}
                before you send these.
              </p>
            </div>
          )}
          {data.truncated && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p>This year has more gifts or donors than one print run holds. Print in smaller groups from the Statements list.</p>
            </div>
          )}
        </div>
      )}

      <main className="mx-auto max-w-5xl space-y-6 px-2 py-6 sm:px-4 print:space-y-0 print:p-0">
        {data === undefined && <div className="mx-auto h-[11in] max-w-[8.5in] animate-pulse rounded-sm bg-neutral-700" />}
        {data === null && <p className="text-center text-sm text-neutral-300">You don&apos;t have access to statements.</p>}
        {data && count === 0 && (
          <p className="text-center text-sm text-neutral-300">No gifts recorded in {year}.</p>
        )}
        {data?.statements.map((s, i) => (
          <LetterSheet key={s.donorId} letter={s.letter} breakAfter={i < count - 1} />
        ))}
      </main>
    </>
  );
}
