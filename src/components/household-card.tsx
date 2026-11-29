"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { House, Pencil, UserPlus, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";

const selectClass = "h-8 w-full rounded-lg border border-input bg-input/30 px-2.5 text-sm text-foreground";

function errMsg(e: unknown) {
  return e instanceof Error ? e.message.replace(/^.*Uncaught Error: /, "").split("\n")[0] : "Something went wrong";
}

export function HouseholdCard({ donor }: { donor: Doc<"donors"> }) {
  const household = useQuery(api.households.get, donor.householdId ? { householdId: donor.householdId } : "skip");
  const suggestions = useQuery(api.households.suggestMembers, { donorId: donor._id });
  const households = useQuery(api.households.list, {});
  const create = useMutation(api.households.create);
  const update = useMutation(api.households.update);
  const setHousehold = useMutation(api.households.setDonorHousehold);

  const [mode, setMode] = useState<"view" | "create" | "join" | "edit">("view");
  const [name, setName] = useState(`${donor.lastName || donor.firstName} Household`);
  const [formal, setFormal] = useState("");
  const [informal, setInformal] = useState("");
  const [joinId, setJoinId] = useState("");
  const [withIds, setWithIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const startCreate = (partner?: { donorId: Id<"donors">; name: string }) => {
    const partnerFirst = partner ? partner.name.split(" ")[0] : "";
    setName(`${donor.lastName || donor.firstName} Household`);
    setInformal(partnerFirst ? `${donor.firstName} and ${partnerFirst}` : donor.firstName);
    setFormal(partnerFirst ? `${donor.firstName} and ${partnerFirst} ${donor.lastName}` : `${donor.firstName} ${donor.lastName}`);
    setWithIds(new Set(partner ? [partner.donorId] : []));
    setMode("create");
  };

  const submitCreate = async () => {
    setBusy(true);
    try {
      await create({
        name,
        formalSalutation: formal,
        informalSalutation: informal,
        donorIds: [donor._id, ...(Array.from(withIds) as Id<"donors">[])],
      });
      toast.success("Household created");
      setMode("view");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const submitJoin = async (householdId: Id<"households">) => {
    setBusy(true);
    try {
      await setHousehold({ donorId: donor._id, householdId });
      toast.success("Added to household");
      setMode("view");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    setBusy(true);
    try {
      await setHousehold({ donorId: donor._id });
      toast.success("Removed from household");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const submitEdit = async () => {
    if (!donor.householdId) return;
    setBusy(true);
    try {
      await update({ householdId: donor.householdId, name, formalSalutation: formal, informalSalutation: informal });
      toast.success("Household updated");
      setMode("view");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const salutationFields = (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-xs text-muted-foreground">
        Household name
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        Envelope / formal
        <Input value={formal} placeholder="Ana and Luis Rivera" onChange={(e) => setFormal(e.target.value)} />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        &quot;Dear ...&quot; greeting
        <Input value={informal} placeholder="Ana and Luis" onChange={(e) => setInformal(e.target.value)} />
      </label>
    </div>
  );

  return (
    <Card className="bg-card">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <House className="h-4 w-4 text-primary" />
          Household
        </CardTitle>
        {donor.householdId && household && mode === "view" && (
          <div className="flex gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Edit household"
              onClick={() => {
                setName(household.name);
                setFormal(household.formalSalutation);
                setInformal(household.informalSalutation);
                setMode("edit");
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Remove from household" disabled={busy} onClick={leave}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {mode === "edit" && (
          <div className="space-y-3">
            {salutationFields}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setMode("view")}>
                Cancel
              </Button>
              <Button size="sm" disabled={busy} onClick={submitEdit}>
                Save
              </Button>
            </div>
          </div>
        )}

        {mode === "view" && donor.householdId && household && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-medium text-foreground">{household.name}</p>
                <p className="text-xs text-muted-foreground">
                  Letters: &quot;Dear {household.informalSalutation || donor.firstName},&quot;
                  {household.formalSalutation ? ` · addressed to ${household.formalSalutation}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold tabular-nums text-foreground">{formatCurrency(household.combined.total)}</p>
                <p className="text-xs text-muted-foreground">combined, {household.combined.giftCount} gifts</p>
              </div>
            </div>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {household.members.map((m) => (
                <li key={m.donorId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  {m.donorId === donor._id ? (
                    <span className="text-foreground">{m.name}</span>
                  ) : (
                    <Link href={`/donors/${m.donorId}`} className="text-foreground hover:underline">
                      {m.name}
                    </Link>
                  )}
                  <span className="tabular-nums text-muted-foreground">{formatCurrency(m.total)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {mode === "view" && !donor.householdId && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Group partners and family who give together. Letters then greet the household, and totals combine.
            </p>
            {suggestions && suggestions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Possible matches at this address</p>
                {suggestions.map((s) => (
                  <div key={s.donorId} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <span className="text-foreground">{s.name}</span>
                    {s.householdId ? (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => submitJoin(s.householdId as Id<"households">)}>
                        Join their household
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => startCreate(s)}>
                        Make a household
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => startCreate()}>
                <UserPlus className="h-3.5 w-3.5" />
                New household
              </Button>
              {households && households.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setMode("join")}>
                  Add to existing
                </Button>
              )}
            </div>
          </div>
        )}

        {mode === "create" && (
          <div className="space-y-3">
            {salutationFields}
            {withIds.size > 0 && (
              <p className="text-xs text-muted-foreground">
                Includes {suggestions?.filter((s) => withIds.has(s.donorId)).map((s) => s.name).join(", ")}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setMode("view")}>
                Cancel
              </Button>
              <Button size="sm" disabled={busy || !name.trim()} onClick={submitCreate}>
                Create household
              </Button>
            </div>
          </div>
        )}

        {mode === "join" && (
          <div className="space-y-3">
            <select className={selectClass} value={joinId} onChange={(e) => setJoinId(e.target.value)} aria-label="Household">
              <option value="">Choose a household…</option>
              {(households ?? []).map((h) => (
                <option key={h._id} value={h._id}>
                  {h.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setMode("view")}>
                Cancel
              </Button>
              <Button size="sm" disabled={busy || !joinId} onClick={() => submitJoin(joinId as Id<"households">)}>
                Add
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
