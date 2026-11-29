"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { RoleGuard } from "@/components/role-guard";
import { CsvImportWizard } from "@/components/csv-import-wizard";
import { CsvExportPanel } from "@/components/csv-export-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function DataPage() {
  const currentUser = useQuery(api.users.getCurrentUser, {});
  const isDirector = currentUser?.role === "CampaignDirector";
  return (
    <RoleGuard allowedRoles={["CampaignDirector", "DevelopmentOfficer"]}>
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Import &amp; export</h1>
          <p className="text-sm text-muted-foreground">
            Bring donors and gift history over from a spreadsheet or another CRM, or take a full copy of your data.
          </p>
        </div>
        <Tabs defaultValue="import" className="w-full">
          <TabsList>
            <TabsTrigger value="import">Import</TabsTrigger>
            {isDirector && <TabsTrigger value="export">Export</TabsTrigger>}
          </TabsList>
          <TabsContent value="import" className="mt-4">
            <CsvImportWizard />
          </TabsContent>
          {isDirector && (
            <TabsContent value="export" className="mt-4">
              <CsvExportPanel />
            </TabsContent>
          )}
        </Tabs>
      </div>
    </RoleGuard>
  );
}
