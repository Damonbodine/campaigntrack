"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useConvex, useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, CircleCheck, FileSpreadsheet, TriangleAlert, Upload, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { downloadCsv, parseCsv, toCsv, type ParsedCsv } from "@/lib/csv";
import { guessMapping, TARGET_FIELDS, type TargetField } from "@/lib/import-mapping";
import { buildPlans, mergeDraftInto, type RowPlan } from "@/lib/import-plan";
import { localToday } from "@/lib/dates";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const BATCH = 100;

type Step = "upload" | "map" | "review" | "importing" | "done";
type Choice = "skip" | "merge" | "create";
type Match = {
  row: number;
  donorId: Id<"donors"> | null;
  donorName: string;
  matchType: "email" | "name+zip" | "name+street";
  detail: string;
  canMerge: boolean;
};
type Stage = "Prospect" | "Identified" | "Qualified" | "Cultivated" | "Solicited" | "Pledged" | "Stewarding" | "Lapsed";
type Tier = "Leadership" | "Major" | "Mid" | "Annual" | "Prospect";
type AckChoice = "NotRequired" | "Pending" | "Sent";

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-input/30 px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:outline-none";

function StepDots({ step }: { step: Step }) {
  const steps: { key: Step; label: string }[] = [
    { key: "upload", label: "File" },
    { key: "map", label: "Columns" },
    { key: "review", label: "Review" },
    { key: "done", label: "Done" },
  ];
  const order: Step[] = ["upload", "map", "review", "importing", "done"];
  const at = order.indexOf(step);
  return (
    <ol className="flex items-center gap-2 text-xs">
      {steps.map((s, i) => {
        const idx = order.indexOf(s.key);
        const active = at >= idx;
        return (
          <li key={s.key} className="flex items-center gap-2">
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-semibold",
                active ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"
              )}
            >
              {i + 1}
            </span>
            <span className={cn("hidden sm:inline", active ? "text-foreground" : "text-muted-foreground")}>{s.label}</span>
            {i < steps.length - 1 && <span className="h-px w-4 bg-border sm:w-8" />}
          </li>
        );
      })}
    </ol>
  );
}

export function CsvImportWizard() {
  const convex = useConvex();
  const importBatch = useMutation(api.importer.importBatch);
  const campaigns = useQuery(api.campaigns.list);
  const currentUser = useQuery(api.users.getCurrentUser, {});
  const officers = useQuery(api.importer.officers, {});
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<TargetField[]>([]);
  const [importGifts, setImportGifts] = useState(true);
  const [campaignId, setCampaignId] = useState<string>("");
  const [ack, setAck] = useState<AckChoice>("NotRequired");
  const [countToward, setCountToward] = useState(false);
  const [stage, setStage] = useState<Stage>("Stewarding");
  const [tier, setTier] = useState<Tier>("Annual");
  const [officerId, setOfficerId] = useState<string>("");

  const [plans, setPlans] = useState<RowPlan[]>([]);
  const [matches, setMatches] = useState<Map<number, Match>>(new Map());
  const [choices, setChoices] = useState<Map<number, Choice>>(new Map());
  const [checking, setChecking] = useState(false);
  const [scanTruncated, setScanTruncated] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<"all" | "matches" | "issues">("all");
  const [showCount, setShowCount] = useState(100);

  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<{
    created: number;
    merged: number;
    gifts: number;
    skipped: number;
    errors: { row: number; error: string }[];
  } | null>(null);

  const isDirector = currentUser?.role === "CampaignDirector";
  const amountMapped = mapping.includes("giftAmount");
  const willImportGifts = importGifts && amountMapped;

  // ---------- step 1: file ----------
  const onFile = async (file: File) => {
    if (file.size > MAX_BYTES) {
      toast.error("That file is over 5 MB. Split it into smaller files.");
      return;
    }
    const text = await file.text();
    const result = parseCsv(text, { maxRows: MAX_ROWS + 1 });
    if (result.headers.length < 2 || result.rows.length === 0) {
      toast.error("We couldn't find a header row and data in that file. Is it a CSV?");
      return;
    }
    if (result.rows.length > MAX_ROWS) {
      toast.error(`Imports are limited to ${MAX_ROWS.toLocaleString()} rows at a time. Split the file and import each part.`);
      return;
    }
    setFileName(file.name);
    setParsed(result);
    setMapping(guessMapping(result.headers));
    setStep("map");
  };

  const sample = (col: number) =>
    (parsed?.rows ?? [])
      .map((r) => r[col])
      .filter((v) => v && v.trim())
      .slice(0, 3)
      .join(" · ");

  const hasName = mapping.some((m) => m === "firstName" || m === "lastName" || m === "fullName" || m === "organizationName");

  // ---------- step 2 -> 3: build and check ----------
  const toReview = async () => {
    if (!parsed) return;
    if (!hasName) {
      toast.error("Map at least one name column (first, last, full name or organization).");
      return;
    }
    if (willImportGifts && !campaignId) {
      toast.error("Pick the campaign these gifts belong to.");
      return;
    }
    const built = buildPlans(parsed.rows, mapping, { importGifts: willImportGifts, today: localToday() });
    setPlans(built);
    setChecking(true);
    setStep("review");
    try {
      const primaries = built.filter((p) => p.errors.length === 0 && p.primaryIndex === p.index);
      const found = new Map<number, Match>();
      let truncated = false;
      for (let i = 0; i < primaries.length; i += 250) {
        const part = primaries.slice(i, i + 250);
        const res = await convex.query(api.importer.findMatches, {
          candidates: part.map((p) => ({
            row: p.index,
            email: p.donor.email,
            firstName: p.donor.firstName,
            lastName: p.donor.lastName,
            zip: p.donor.zip,
            street: p.donor.street,
          })),
        });
        if (!res) throw new Error("Your role can't import donors");
        truncated = truncated || res.scanTruncated;
        for (const m of res.matches) found.set(m.row, m);
      }
      const nextChoices = new Map<number, Choice>();
      for (const [index, m] of found) nextChoices.set(index, m.canMerge ? "merge" : "skip");
      setMatches(found);
      setChoices(nextChoices);
      setScanTruncated(truncated);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't check for duplicates");
      setStep("map");
    } finally {
      setChecking(false);
    }
  };

  const stats = useMemo(() => {
    let create = 0;
    let merge = 0;
    let skip = 0;
    let errors = 0;
    let gifts = 0;
    let folded = 0;
    for (const p of plans) {
      if (p.errors.length) {
        errors++;
        continue;
      }
      if (p.primaryIndex !== p.index) {
        folded++;
        const c = choices.get(p.primaryIndex);
        if (c !== "skip" && p.gift) gifts++;
        continue;
      }
      const c = matches.has(p.index) ? choices.get(p.index) ?? "skip" : "create";
      if (c === "create") create++;
      else if (c === "merge") merge++;
      else skip++;
      if (c !== "skip" && p.gift) gifts++;
    }
    return { create, merge, skip, errors, gifts, folded };
  }, [plans, matches, choices]);

  const setAllMatches = (c: Choice) => {
    const next = new Map(choices);
    for (const [index, m] of matches) next.set(index, c === "merge" && !m.canMerge ? "skip" : c);
    setChoices(next);
  };

  // ---------- step 4: import ----------
  const runImport = async () => {
    setStep("importing");
    setProgress(0);
    const options = {
      campaignId: willImportGifts && campaignId ? (campaignId as Id<"campaigns">) : undefined,
      giftAcknowledgment: ack,
      countTowardCampaign: willImportGifts && countToward,
      assignedOfficerId: isDirector && officerId ? (officerId as Id<"users">) : undefined,
      defaultStage: stage,
      defaultTier: tier,
    };
    const errors: { row: number; error: string }[] = [];
    let created = 0;
    let merged = 0;
    let gifts = 0;
    let skipped = 0;
    const createdIdByIndex = new Map<number, Id<"donors">>();

    type Payload = {
      row: number;
      action: "create" | "merge";
      mergeIntoId?: Id<"donors">;
      donor: RowPlan["donor"];
      gift?: NonNullable<RowPlan["gift"]>;
    };

    // Pass 1: one row per donor. Later rows for the same donor contribute
    // missing details now and their gifts in pass 2.
    const byPrimary = new Map<number, RowPlan[]>();
    for (const p of plans) {
      if (p.errors.length) {
        errors.push({ row: p.row, error: p.errors.join("; ") });
        continue;
      }
      if (p.primaryIndex !== p.index) {
        const list = byPrimary.get(p.primaryIndex) ?? [];
        list.push(p);
        byPrimary.set(p.primaryIndex, list);
      }
    }
    const pass1: Payload[] = [];
    const pass2: { plan: RowPlan; primary: number }[] = [];
    for (const p of plans) {
      if (p.errors.length || p.primaryIndex !== p.index) continue;
      const match = matches.get(p.index);
      const choice: Choice = match ? choices.get(p.index) ?? "skip" : "create";
      const followers = byPrimary.get(p.index) ?? [];
      if (choice === "skip") {
        skipped += 1 + followers.length;
        continue;
      }
      let donor = p.donor;
      for (const f of followers) donor = mergeDraftInto(donor, f.donor);
      const payload: Payload = {
        row: p.index,
        action: choice === "merge" ? "merge" : "create",
        mergeIntoId: choice === "merge" && match?.donorId ? match.donorId : undefined,
        donor,
        gift: p.gift ?? undefined,
      };
      if (choice === "merge" && !payload.mergeIntoId) {
        skipped += 1 + followers.length;
        continue;
      }
      pass1.push(payload);
      for (const f of followers) if (f.gift) pass2.push({ plan: f, primary: p.index });
    }

    const total = pass1.length + pass2.length || 1;
    let done = 0;
    try {
      for (let i = 0; i < pass1.length; i += BATCH) {
        const part = pass1.slice(i, i + BATCH);
        const res = await importBatch({ rows: part, options });
        created += res.created;
        merged += res.merged;
        gifts += res.giftsCreated;
        for (const r of res.results) {
          if (r.donorId) createdIdByIndex.set(r.row, r.donorId);
          if (r.status === "error") errors.push({ row: r.row + 1, error: r.error ?? "Failed" });
        }
        done += part.length;
        setProgress(Math.round((done / total) * 100));
      }
      const pass2Payloads: Payload[] = [];
      for (const { plan, primary } of pass2) {
        const target = createdIdByIndex.get(primary);
        if (!target || !plan.gift) {
          errors.push({ row: plan.row, error: "Its donor wasn't imported, so the gift was skipped" });
          continue;
        }
        pass2Payloads.push({ row: plan.index, action: "merge", mergeIntoId: target, donor: plan.donor, gift: plan.gift });
      }
      for (let i = 0; i < pass2Payloads.length; i += BATCH) {
        const part = pass2Payloads.slice(i, i + BATCH);
        const res = await importBatch({ rows: part, options });
        gifts += res.giftsCreated;
        for (const r of res.results) {
          if (r.status === "error") errors.push({ row: r.row + 1, error: r.error ?? "Failed" });
        }
        done += part.length;
        setProgress(Math.round((done / total) * 100));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import stopped");
      errors.push({ row: 0, error: "Import stopped early. Rows before this point were saved." });
    }
    setProgress(100);
    setSummary({ created, merged, gifts, skipped, errors });
    setStep("done");
  };

  const reset = () => {
    setStep("upload");
    setParsed(null);
    setPlans([]);
    setMatches(new Map());
    setChoices(new Map());
    setSummary(null);
    setFileName("");
    if (fileRef.current) fileRef.current.value = "";
  };

  // ---------- render ----------
  return (
    <div className="space-y-5">
      <StepDots step={step} />

      {step === "upload" && (
        <Card className="bg-card">
          <CardContent>
            <label
              className="flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border px-4 py-12 text-center transition-colors hover:border-primary/60"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void onFile(f);
              }}
            >
              <Upload className="h-8 w-8 text-primary" />
              <span className="font-medium text-foreground">Drop a CSV here, or tap to choose one</span>
              <span className="max-w-md text-xs text-muted-foreground">
                Exports from Bloomerang, Little Green Light, DonorPerfect, Neon, Givebutter or a spreadsheet all work.
                One row per donor, or one row per gift. Up to {MAX_ROWS.toLocaleString()} rows.
              </span>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onFile(f);
                }}
              />
            </label>
          </CardContent>
        </Card>
      )}

      {step === "map" && parsed && (
        <div className="space-y-4">
          <Card className="bg-card">
            <CardContent className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                <FileSpreadsheet className="h-4 w-4 text-primary" />
                {fileName}
              </p>
              <p className="text-xs text-muted-foreground">
                {parsed.rows.length.toLocaleString()} rows · {parsed.headers.length} columns. We matched the columns we
                recognized. Check them, then continue.
              </p>
            </CardContent>
          </Card>

          <div className="space-y-2">
            {parsed.headers.map((h, i) => (
              <div
                key={`${h}-${i}`}
                className={cn(
                  "grid gap-2 rounded-xl border bg-card px-3 py-2.5 sm:grid-cols-[1fr_14rem] sm:items-center",
                  mapping[i] === "ignore" ? "border-border opacity-70" : "border-primary/30"
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{h}</p>
                  <p className="truncate text-xs text-muted-foreground">{sample(i) || "empty"}</p>
                </div>
                <select
                  aria-label={`Field for ${h}`}
                  className={selectClass}
                  value={mapping[i]}
                  onChange={(e) => {
                    const next = [...mapping];
                    const value = e.target.value as TargetField;
                    // One column per field: free the old owner.
                    if (value !== "ignore") {
                      const prev = next.indexOf(value);
                      if (prev >= 0 && prev !== i) next[prev] = "ignore";
                    }
                    next[i] = value;
                    setMapping(next);
                  }}
                >
                  {(["", "Donor", "Gift"] as const).map((group) => (
                    <optgroup key={group || "none"} label={group || "Skip"}>
                      {TARGET_FIELDS.filter((f) => f.group === group).map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <Card className="bg-card">
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                New donors start at stage
                <select className={selectClass} value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
                  {(["Prospect", "Identified", "Qualified", "Cultivated", "Solicited", "Pledged", "Stewarding", "Lapsed"] as const).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                and tier
                <select className={selectClass} value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
                  {(["Annual", "Mid", "Major", "Leadership", "Prospect"] as const).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              {isDirector && officers && officers.length > 0 && (
                <label className="grid gap-1 text-xs font-medium text-muted-foreground sm:col-span-2">
                  Assign new donors to
                  <select className={selectClass} value={officerId} onChange={(e) => setOfficerId(e.target.value)}>
                    <option value="">Nobody yet</option>
                    {officers.map((o) => (
                      <option key={o._id} value={o._id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!isDirector && (
                <p className="text-xs text-muted-foreground sm:col-span-2">New donors will be assigned to you.</p>
              )}

              {amountMapped && (
                <div className="space-y-3 rounded-lg border border-border p-3 sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={importGifts} onChange={(e) => setImportGifts(e.target.checked)} />
                    Import gifts from the amount column
                  </label>
                  {importGifts && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                        Campaign for these gifts
                        <select className={selectClass} value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                          <option value="">Choose…</option>
                          {(campaigns ?? []).map((c) => (
                            <option key={c._id} value={c._id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                        Thank-you status
                        <select className={selectClass} value={ack} onChange={(e) => setAck(e.target.value as AckChoice)}>
                          <option value="NotRequired">Already handled (history)</option>
                          <option value="Sent">Mark as acknowledged</option>
                          <option value="Pending">Add to the thank-you queue</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-2 text-sm text-foreground sm:col-span-2">
                        <input type="checkbox" className="h-4 w-4 accent-primary" checked={countToward} onChange={(e) => setCountToward(e.target.checked)} />
                        Count these gifts toward the campaign thermometer
                      </label>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={reset} className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Different file
            </Button>
            <Button size="lg" onClick={toReview} className="gap-1.5">
              Check rows
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {step === "review" && (
        <div className="space-y-4">
          {checking ? (
            <Card className="bg-card">
              <CardContent className="flex items-center gap-3 py-8">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                <p className="text-sm text-muted-foreground">Checking {plans.length.toLocaleString()} rows against your donors…</p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "New donors", value: stats.create, tone: "text-foreground" },
                  { label: "Update existing", value: stats.merge, tone: "text-sky-300" },
                  { label: "Skip", value: stats.skip, tone: "text-muted-foreground" },
                  { label: "Rows with errors", value: stats.errors, tone: stats.errors ? "text-red-300" : "text-foreground" },
                ].map((s) => (
                  <Card key={s.label} size="sm" className="bg-card">
                    <CardContent>
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{s.label}</p>
                      <p className={cn("text-2xl font-bold tabular-nums", s.tone)}>{s.value.toLocaleString()}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {willImportGifts ? `${stats.gifts.toLocaleString()} gifts will be recorded. ` : ""}
                {stats.folded
                  ? `${stats.folded.toLocaleString()} rows repeat a donor from earlier in the file and will be combined. `
                  : ""}
                &quot;Update existing&quot; only fills in blank fields; it never overwrites what&apos;s already there.
              </p>
              {scanTruncated && (
                <p className="text-xs text-amber-300">
                  Your database is large, so duplicates were checked against the first 8,000 donors only.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {(
                    [
                      ["all", `All ${plans.length}`],
                      ["matches", `Matches ${matches.size}`],
                      ["issues", `Issues ${plans.filter((p) => p.errors.length || p.warnings.length).length}`],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setReviewFilter(v)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium",
                        reviewFilter === v ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {matches.size > 0 && (
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => setAllMatches("merge")}>
                      Update all matches
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setAllMatches("skip")}>
                      Skip all matches
                    </Button>
                  </div>
                )}
              </div>

              <ul className="space-y-2">
                {plans
                  .filter((p) =>
                    reviewFilter === "all"
                      ? true
                      : reviewFilter === "matches"
                        ? matches.has(p.index)
                        : p.errors.length > 0 || p.warnings.length > 0
                  )
                  .slice(0, showCount)
                  .map((p) => {
                    const m = matches.get(p.index);
                    const choice = m ? choices.get(p.index) ?? "skip" : null;
                    const folded = p.primaryIndex !== p.index;
                    const name =
                      [p.donor.firstName, p.donor.lastName].filter(Boolean).join(" ") || p.donor.organizationName || "No name";
                    return (
                      <li
                        key={p.index}
                        className={cn(
                          "rounded-xl border bg-card px-3 py-2.5",
                          p.errors.length ? "border-red-500/40" : m ? "border-sky-500/30" : "border-border"
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              <span className="mr-2 text-xs tabular-nums text-muted-foreground">#{p.row}</span>
                              {name}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {[p.donor.email, [p.donor.city, p.donor.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                              {p.gift ? ` · gift $${p.gift.amount.toLocaleString()} on ${p.gift.giftDate}` : ""}
                            </p>
                          </div>
                          {folded && !p.errors.length && (
                            <span className="shrink-0 text-[11px] text-muted-foreground">Same donor as #{p.primaryIndex + 1}</span>
                          )}
                        </div>
                        {p.errors.map((e) => (
                          <p key={e} className="mt-1 text-xs text-red-300">
                            {e}
                          </p>
                        ))}
                        {p.warnings.map((w) => (
                          <p key={w} className="mt-1 text-xs text-amber-300">
                            {w}
                          </p>
                        ))}
                        {m && (
                          <div className="mt-2 rounded-lg bg-muted/40 px-2.5 py-2">
                            <p className="text-xs text-foreground">
                              Looks like <span className="font-medium">{m.donorName}</span>
                              <span className="text-muted-foreground">
                                {" "}
                                (same {m.matchType === "email" ? "email" : m.matchType === "name+zip" ? "name and ZIP" : "name and street"}
                                {m.detail ? ` · ${m.detail}` : ""})
                              </span>
                            </p>
                            <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-background p-0.5">
                              {(["skip", "merge", "create"] as const).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  disabled={c === "merge" && !m.canMerge}
                                  onClick={() => setChoices(new Map(choices).set(p.index, c))}
                                  className={cn(
                                    "rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-40",
                                    choice === c ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                                  )}
                                >
                                  {c === "skip" ? "Skip" : c === "merge" ? "Update" : "Create new"}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
              </ul>
              {plans.length > showCount && (
                <Button variant="ghost" className="w-full" onClick={() => setShowCount((n) => n + 200)}>
                  Show more rows
                </Button>
              )}

              <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
                <Button variant="ghost" onClick={() => setStep("map")} className="gap-1.5">
                  <ArrowLeft className="h-4 w-4" />
                  Columns
                </Button>
                <Button size="lg" onClick={runImport} disabled={stats.create + stats.merge === 0} className="gap-1.5">
                  <Users className="h-4 w-4" />
                  Import {(stats.create + stats.merge).toLocaleString()} donor{stats.create + stats.merge === 1 ? "" : "s"}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {step === "importing" && (
        <Card className="bg-card">
          <CardContent className="space-y-3 py-8">
            <p className="text-sm font-medium text-foreground">Importing… keep this tab open.</p>
            <Progress value={progress} />
            <p className="text-xs tabular-nums text-muted-foreground">{progress}%</p>
          </CardContent>
        </Card>
      )}

      {step === "done" && summary && (
        <Card className="bg-card">
          <CardContent className="space-y-4 py-6">
            <div className="flex items-center gap-3">
              <CircleCheck className="h-8 w-8 text-primary" />
              <div>
                <p className="font-semibold text-foreground">Import finished</p>
                <p className="text-sm text-muted-foreground">
                  {summary.created.toLocaleString()} new · {summary.merged.toLocaleString()} updated ·{" "}
                  {summary.gifts.toLocaleString()} gifts · {summary.skipped.toLocaleString()} skipped
                </p>
              </div>
            </div>
            {summary.errors.length > 0 && (
              <div className="space-y-2 rounded-lg border border-red-500/30 bg-red-500/5 p-3">
                <p className="flex items-center gap-1.5 text-sm font-medium text-red-300">
                  <TriangleAlert className="h-4 w-4" />
                  {summary.errors.length} row{summary.errors.length === 1 ? "" : "s"} not imported
                </p>
                <ul className="max-h-48 space-y-0.5 overflow-auto text-xs text-muted-foreground">
                  {summary.errors.slice(0, 50).map((e, i) => (
                    <li key={i}>
                      {e.row ? `Row ${e.row}: ` : ""}
                      {e.error}
                    </li>
                  ))}
                </ul>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadCsv(
                      "import-errors.csv",
                      toCsv(
                        ["Row", "Problem", ...(parsed?.headers ?? [])],
                        summary.errors.map((e) => [e.row, e.error, ...(e.row > 0 ? parsed?.rows[e.row - 1] ?? [] : [])])
                      )
                    )
                  }
                >
                  Download rows to fix
                </Button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Link href="/donors" className="text-sm text-primary hover:underline">
                View donors
              </Link>
              <button type="button" onClick={reset} className="text-sm text-muted-foreground hover:text-foreground">
                Import another file
              </button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
