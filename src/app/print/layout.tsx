"use client";

import { useEffect } from "react";
import { useAuth, UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { redirect } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { Toaster } from "@/components/ui/sonner";

// Print pages: signed-in, active staff only, and no app chrome so the
// browser's print dialog shows just the letters.
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  const { isSignedIn, isLoaded } = useAuth();
  const upsertCurrentUser = useMutation(api.users.upsertCurrentUser);
  const currentUser = useQuery(api.users.getCurrentUser, isSignedIn ? {} : "skip");

  useEffect(() => {
    if (isSignedIn) upsertCurrentUser({}).catch(console.error);
  }, [isSignedIn, upsertCurrentUser]);

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }
  if (!isSignedIn) redirect("/sign-in");

  if (currentUser && currentUser.status !== "Active") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="flex max-w-sm flex-col items-center gap-4 text-center">
          <p className="text-base font-semibold text-foreground">Waiting for access</p>
          <p className="text-sm text-muted-foreground">
            A Campaign Director needs to activate your account before you can print letters.
          </p>
          <UserButton />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-800 print:bg-white">
      {children}
      <Toaster richColors position="top-right" />
    </div>
  );
}
