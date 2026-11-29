"use client";

import { RoleGuard } from "@/components/role-guard";
import { TodayList } from "@/components/today-list";

export default function TodayPage() {
  return (
    <RoleGuard allowedRoles={["CampaignDirector", "DevelopmentOfficer", "DataEntry"]}>
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Today</h1>
          <p className="text-sm text-muted-foreground">
            Who to call, thank and follow up with, in priority order. One tap logs it.
          </p>
        </div>
        <TodayList />
      </div>
    </RoleGuard>
  );
}
