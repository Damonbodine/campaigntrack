"use client";

import { useState } from "react";
import { useConvex } from "convex/react";
import { toast } from "sonner";
import { Download, ShieldCheck } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { downloadCsv, toCsv } from "@/lib/csv";
import { localToday } from "@/lib/dates";

type Kind = "donors" | "gifts" | "pledges";

const META: Record<Kind, { title: string; blurb: string }> = {
  donors: { title: "Donors", blurb: "Contact details, stage, tier, officer and household." },
  gifts: { title: "Gifts", blurb: "Every gift with donor, campaign, method and thank-you status." },
  pledges: { title: "Pledges", blurb: "Commitments, schedule, paid and remaining." },
};

const PAGE = 500;
const MAX_PAGES = 200; // 100,000 rows

export function CsvExportPanel() {
  const convex = useConvex();
  const [busy, setBusy] = useState<Kind | null>(null);
  const [count, setCount] = useState(0);

  async function collect<T extends Record<string, string | number>>(
    fetchPage: (cursor: string | null) => Promise<{ page: T[]; isDone: boolean; continueCursor: string } | null>
  ): Promise<T[]> {
    const out: T[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < MAX_PAGES; i++) {
      const res = await fetchPage(cursor);
      if (!res) throw new Error("Only Campaign Directors can export data");
      out.push(...res.page);
      setCount(out.length);
      if (res.isDone) break;
      cursor = res.continueCursor;
    }
    return out;
  }

  const run = async (kind: Kind) => {
    setBusy(kind);
    setCount(0);
    try {
      let rows: Record<string, string | number>[] = [];
      if (kind === "donors") {
        rows = await collect((cursor) =>
          convex.query(api.exporter.donorsPage, { paginationOpts: { numItems: PAGE, cursor } })
        );
      } else if (kind === "gifts") {
        rows = await collect((cursor) =>
          convex.query(api.exporter.giftsPage, { paginationOpts: { numItems: PAGE, cursor } })
        );
      } else {
        rows = await collect((cursor) =>
          convex.query(api.exporter.pledgesPage, { paginationOpts: { numItems: PAGE, cursor } })
        );
      }
      if (rows.length === 0) {
        toast.info(`No ${kind} to export yet`);
        return;
      }
      const headers = Object.keys(rows[0]);
      downloadCsv(
        `campaigntrack-${kind}-${localToday()}.csv`,
        toCsv(
          headers,
          rows.map((r) => headers.map((h) => r[h]))
        )
      );
      toast.success(`Exported ${rows.length.toLocaleString()} ${kind}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      {(Object.keys(META) as Kind[]).map((k) => (
        <Card key={k} className="bg-card">
          <CardContent className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-foreground">{META[k].title}</p>
              <p className="text-xs text-muted-foreground">{META[k].blurb}</p>
            </div>
            <Button variant="outline" onClick={() => run(k)} disabled={busy !== null} className="gap-1.5">
              <Download className="h-4 w-4" />
              {busy === k ? `${count.toLocaleString()}…` : "CSV"}
            </Button>
          </CardContent>
        </Card>
      ))}
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Exports open cleanly in Excel and Google Sheets. Cells that look like formulas are kept as plain text. Only
        Campaign Directors can export; files contain donor contact details, so store them carefully.
      </p>
    </div>
  );
}
