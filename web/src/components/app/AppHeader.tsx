"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { cn } from "@/lib/utils";
import { DUR, EASE, prefersReducedMotion } from "@/lib/motion";
import { LogoMark } from "./Logo";

gsap.registerPlugin(useGSAP);

export function AppHeader({ name, connected }: { name: string | null; connected: Record<string, boolean> }) {
  const rootRef = useRef<HTMLElement>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const linked = ["food", "zomato"].filter((k) => connected[k]).length;

  useGSAP(
    () => {
      if (!rootRef.current || prefersReducedMotion()) return;
      gsap.from(rootRef.current, { y: -24, opacity: 0, duration: DUR.base, ease: EASE.out });
    },
    { scope: rootRef }
  );

  return (
    <header ref={rootRef} className="sticky top-0 z-20 border-b border-border bg-surface/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-4 md:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <LogoMark className="size-9 shrink-0" />
          <div className="min-w-0 leading-tight">
            <p className="truncate font-heading text-lg font-extrabold tracking-[-0.02em] text-foreground">BiteAhead</p>
            <p className="hidden truncate text-sm text-muted-foreground md:block">
              {name ? `${name}, every app in one search` : "Every app in one search"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={cn(
              "hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold sm:flex",
              linked ? "border-success/25 bg-success/12 text-success" : "border-border bg-surface-elevated text-muted-foreground"
            )}
          >
            <span className={cn("size-1.5 rounded-full", linked ? "animate-pulse bg-success" : "bg-muted-foreground")} />
            {linked ? `${linked} of 2 apps connected` : "No apps connected"}
          </span>
          <button
            type="button"
            aria-label="Switch between light and dark mode"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-elevated text-muted-foreground transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            <Sun className="hidden size-4 dark:block" aria-hidden />
            <Moon className="size-4 dark:hidden" aria-hidden />
          </button>
        </div>
      </div>
    </header>
  );
}
