"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
import { api } from "@/convex/_generated/api";
import {
  buildAcknowledgment,
  buildStatement,
  LETTER_DEFAULTS,
  MERGE_FIELDS,
  resolveSettings,
} from "@/convex/lib/letters";
import { LetterSheet } from "@/components/letter-sheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { localToday } from "@/lib/dates";

type Saved = {
  legalName: string;
  ein: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  website: string;
  signerName: string;
  signerTitle: string;
  replyToEmail: string;
  ackSubject: string;
  ackTemplate: string;
  noGoodsText: string;
  quidProQuoText: string;
  inKindText: string;
  receiptFooter: string;
  statementSubject: string;
  statementTemplate: string;
  fiscalYearStartMonth: number;
  upgradeThreshold: number;
};
type TextKey = Exclude<keyof Saved, "fiscalYearStartMonth" | "upgradeThreshold">;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const SAMPLE_DONOR = {
  firstName: "Ana",
  lastName: "Rivera",
  donorType: "Individual",
  street: "412 Oak Lane",
  city: "Austin",
  state: "TX",
  zip: "78702",
};

function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("grid gap-1.5", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

function OrgForm({ initial, canEdit }: { initial: Saved; canEdit: boolean }) {
  const update = useMutation(api.orgSettings.update);
  const [form, setForm] = useState<Saved>(initial);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<"cash" | "event" | "inkind" | "statement">("cash");
  const [focusKey, setFocusKey] = useState<TextKey>("ackTemplate");
  const refs = useRef<Partial<Record<TextKey, HTMLTextAreaElement | null>>>({});

  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof Saved>(k: K, value: Saved[K]) => setForm((f) => ({ ...f, [k]: value }));

  const insertField = (key: string) => {
    const el = refs.current[focusKey];
    const token = `{{${key}}}`;
    const current = form[focusKey];
    if (!el) {
      set(focusKey, current + token);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    set(focusKey, next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const letter = useMemo(() => {
    const s = resolveSettings(form);
    const today = localToday();
    if (preview === "statement") {
      const y = Number(today.slice(0, 4)) - 1;
      return buildStatement({
        settings: s,
        donor: SAMPLE_DONOR,
        household: { name: "Rivera Household", formalSalutation: "Ana and Luis Rivera", informalSalutation: "Ana and Luis" },
        year: y,
        gifts: [
          { amount: 250, giftDate: `${y}-02-14`, giftType: "Check", checkNumber: "1042", campaignName: "Annual Fund" },
          { amount: 500, giftDate: `${y}-10-03`, giftType: "CreditCard", goodsServicesValue: 120, campaignName: "Fall Gala" },
          { amount: 0, giftDate: `${y}-12-01`, giftType: "InKind", inKindDescription: "Two laptops" },
        ],
        today,
      });
    }
    return buildAcknowledgment({
      settings: s,
      donor: SAMPLE_DONOR,
      household: null,
      gift:
        preview === "inkind"
          ? { amount: 0, giftDate: today, giftType: "InKind", inKindDescription: "a gently used upright piano" }
          : preview === "event"
            ? { amount: 300, giftDate: today, giftType: "CreditCard", goodsServicesValue: 90, goodsServicesDescription: "two gala dinner tickets" }
            : { amount: 250, giftDate: today, giftType: "Check", checkNumber: "1042", designation: "Scholarships" },
      campaignName: "Building Tomorrow Campaign",
      today,
    });
  }, [form, preview]);

  const save = async () => {
    setSaving(true);
    try {
      await update({ ...form, fiscalYearStartMonth: Number(form.fiscalYearStartMonth), upgradeThreshold: Number(form.upgradeThreshold) });
      toast.success("Organization settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message.replace(/^.*Uncaught Error: /, "") : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const text = (k: TextKey, placeholder?: string) => (
    <Input disabled={!canEdit} value={form[k]} placeholder={placeholder} onChange={(e) => set(k, e.target.value)} />
  );

  const area = (k: TextKey, defaultText: string, rows = 4) => (
    <div className="space-y-1.5">
      <Textarea
        ref={(el) => {
          refs.current[k] = el;
        }}
        disabled={!canEdit}
        rows={rows}
        value={form[k]}
        placeholder={defaultText}
        onFocus={() => setFocusKey(k)}
        onChange={(e) => set(k, e.target.value)}
        className="font-mono text-xs leading-relaxed"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">{form[k] ? "Custom wording" : "Using the standard wording shown"}</span>
        {canEdit && form[k] !== "" && (
          <button
            type="button"
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => set(k, "")}
          >
            <RotateCcw className="h-3 w-3" />
            Use standard wording
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        {!canEdit && (
          <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            Only a Campaign Director can change these settings.
          </p>
        )}
        <Card className="bg-card">
          <CardHeader>
            <CardTitle>Letterhead</CardTitle>
            <CardDescription>Printed at the top of every thank-you and statement.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field label="Legal name" className="sm:col-span-2">
              {text("legalName", "Helping Hands Community Center, Inc.")}
            </Field>
            <Field label="EIN (optional)" hint="Shown in the letter footer when set.">
              {text("ein", "12-3456789")}
            </Field>
            <Field label="Phone">{text("phone", "(512) 555-0100")}</Field>
            <Field label="Street" className="sm:col-span-2">
              {text("street", "100 Congress Ave")}
            </Field>
            <Field label="City">{text("city", "Austin")}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="State">{text("state", "TX")}</Field>
              <Field label="ZIP">{text("zip", "78701")}</Field>
            </div>
            <Field label="Website" className="sm:col-span-2">
              {text("website", "helpinghands.org")}
            </Field>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardHeader>
            <CardTitle>Signer and replies</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field label="Signer name">{text("signerName", "Pat Lee")}</Field>
            <Field label="Signer title">{text("signerTitle", "Executive Director")}</Field>
            <Field label="Reply-to email" hint="Donor replies to emailed letters go here." className="sm:col-span-2">
              {text("replyToEmail", "development@helpinghands.org")}
            </Field>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardHeader>
            <CardTitle>Thank-you letter</CardTitle>
            <CardDescription>Blank lines start a new paragraph. Tap a field to insert it where your cursor is.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {MERGE_FIELDS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  title={f.label}
                  disabled={!canEdit}
                  onClick={() => insertField(f.key)}
                  className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  {`{{${f.key}}}`}
                </button>
              ))}
            </div>
            <Field label="Email subject">{text("ackSubject", LETTER_DEFAULTS.ackSubject)}</Field>
            <Field label="Letter">{area("ackTemplate", LETTER_DEFAULTS.ackTemplate, 9)}</Field>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardHeader>
            <CardTitle>Receipt wording</CardTitle>
            <CardDescription>
              Standard acknowledgment language, printed under the gift details. Edit it to match what your auditor or
              attorney recommends.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field label="No goods or services provided">{area("noGoodsText", LETTER_DEFAULTS.noGoodsText, 2)}</Field>
            <Field
              label="Goods or services provided (quid pro quo)"
              hint="Fields: {{goodsDescription}}, {{goodsValue}}, {{netAmount}}"
            >
              {area("quidProQuoText", LETTER_DEFAULTS.quidProQuoText, 4)}
            </Field>
            <Field label="In-kind gifts" hint="Describes the item. Never states a value. Field: {{itemDescription}}">
              {area("inKindText", LETTER_DEFAULTS.inKindText, 3)}
            </Field>
            <Field label="Footer" hint="Field {{einLine}} prints your EIN when it's set.">
              {area("receiptFooter", LETTER_DEFAULTS.receiptFooter, 3)}
            </Field>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardHeader>
            <CardTitle>Year-end statement</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field label="Email subject">{text("statementSubject", LETTER_DEFAULTS.statementSubject)}</Field>
            <Field label="Letter" hint="Fields: {{taxYear}}, {{yearTotal}}, {{giftCount}}">
              {area("statementTemplate", LETTER_DEFAULTS.statementTemplate, 7)}
            </Field>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardHeader>
            <CardTitle>Fundraising year</CardTitle>
            <CardDescription>Used for &quot;gave last year&quot; on the Today list. Statements always use the calendar year.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field label="Fiscal year starts in">
              <select
                disabled={!canEdit}
                value={form.fiscalYearStartMonth}
                onChange={(e) => set("fiscalYearStartMonth", Number(e.target.value))}
                className="h-8 rounded-lg border border-input bg-input/30 px-2.5 text-sm text-foreground"
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Upgrade candidate threshold" hint="A single gift at or above this flags an Annual or Mid donor.">
              <Input
                disabled={!canEdit}
                type="number"
                min={0}
                step={100}
                value={form.upgradeThreshold}
                onChange={(e) => set("upgradeThreshold", Number(e.target.value))}
              />
            </Field>
          </CardContent>
        </Card>

        {canEdit && (
          <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-end gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
            {dirty && <span className="mr-auto text-xs text-muted-foreground">Unsaved changes</span>}
            <Button variant="ghost" disabled={!dirty || saving} onClick={() => setForm(initial)}>
              Discard
            </Button>
            <Button size="lg" disabled={!dirty || saving} onClick={save}>
              {saving ? "Saving…" : "Save settings"}
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-3 xl:sticky xl:top-4 xl:self-start">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-muted-foreground">Preview</span>
          {(
            [
              ["cash", "Cash gift"],
              ["event", "Event ticket"],
              ["inkind", "In-kind"],
              ["statement", "Year-end"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPreview(k)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium",
                preview === k ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="max-h-[80vh] overflow-auto rounded-lg bg-neutral-800 p-2 sm:p-4">
          <LetterSheet letter={letter} breakAfter={false} className="sm:min-h-0" />
        </div>
        <p className="text-[11px] text-muted-foreground">
          Sample donor and gift. This wording is a starting point, not tax or legal advice.
        </p>
      </div>
    </div>
  );
}

export function OrgSettingsForm() {
  const data = useQuery(api.orgSettings.get, {});
  if (data === undefined) return <Skeleton className="h-96 w-full" />;
  if (data === null) return <p className="text-sm text-muted-foreground">Organization settings are for staff accounts.</p>;
  return <OrgForm key={data.updatedAt ?? "new"} initial={data.saved} canEdit={data.canEdit} />;
}
