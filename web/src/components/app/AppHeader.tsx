"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Moon, Sun, Plus, Check, Wallet } from "lucide-react";
import { useTheme } from "next-themes";

import { cn } from "@/lib/utils";
import { api, formatINR, type Budget } from "@/lib/api";
import { DUR, EASE, prefersReducedMotion } from "@/lib/motion";
import { CONNECTIONS } from "@/lib/platforms";
import { LogoMark } from "./Logo";

gsap.registerPlugin(useGSAP);

export function AppHeader({ name, connected, budget }: { name: string | null; connected: Record<string, boolean>; budget?: Budget }) {
  const rootRef = useRef<HTMLElement>(null);
  const { resolvedTheme, setTheme } = useTheme();

  useGSAP(
    () => {
      if (!rootRef.current || prefersReducedMotion()) return;
      gsap.from(rootRef.current, { y: -24, opacity: 0, duration: DUR.base, ease: EASE.out });
    },
    { scope: rootRef }
  );

  return (
    <header
      ref={rootRef}
      className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/90 px-5 py-3 backdrop-blur lg:px-8"
    >
      <div className="flex min-w-0 items-center gap-3">
        <LogoMark className="size-9 shrink-0" />
        <div className="min-w-0 leading-tight">
          <p className="truncate font-heading text-lg font-extrabold tracking-[-0.02em] text-foreground">BiteAhead</p>
          <p className="hidden text-sm leading-[1.4] text-muted-foreground md:block">
            {name ? `Hi ${name}, every app in one search` : "Every app in one search"}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 overflow-x-auto">
        {budget?.budget ? (
          <span
            title={`${formatINR(budget.spent)} of ${formatINR(budget.budget)} spent through BiteAhead this month, ${budget.days_left} days to go`}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold leading-[1.4] tabular-nums",
              (budget.left ?? 0) < 0 ? "border-danger/30 bg-danger/10 text-danger" : "border-border bg-surface-elevated text-foreground"
            )}
          >
            <Wallet className="size-3.5 text-brand-500" aria-hidden />
            {(budget.left ?? 0) < 0 ? `${formatINR(-budget.left!)} over budget` : `${formatINR(budget.left!)} left`}
          </span>
        ) : null}
        {CONNECTIONS.map(({ vertical, label }) => {
          const on = connected[vertical];
          return (
            <a
              key={vertical}
              href={on ? undefined : api.connectUrl(vertical)}
              aria-disabled={on || undefined}
              title={on ? `${label} connected` : `Connect ${label} to see real bills and order`}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold leading-[1.4] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500",
                on
                  ? "border-success/25 bg-success/12 text-success"
                  : "border-border bg-surface-elevated text-muted-foreground hover:border-brand-300 hover:text-foreground"
              )}
            >
              {on ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <Plus className="size-3.5" strokeWidth={3} aria-hidden />}
              {label}
            </a>
          );
        })}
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
    </header>
  );
}
