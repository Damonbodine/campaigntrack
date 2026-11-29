"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PrintToolbarProps {
  backHref: string;
  backLabel: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  canPrint?: boolean;
}

/** Sticky bar above the paper. Hidden when printing. */
export function PrintToolbar({ backHref, backLabel, title, subtitle, children, canPrint = true }: PrintToolbarProps) {
  return (
    <div className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
        <Link href={backHref} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5")}>
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">{backLabel}</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{title}</p>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {children}
          <Button size="sm" onClick={() => window.print()} disabled={!canPrint} className="gap-1.5">
            <Printer className="h-4 w-4" />
            Print
          </Button>
        </div>
      </div>
    </div>
  );
}
