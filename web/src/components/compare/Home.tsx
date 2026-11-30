"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, Copy, History, PlugZap, Sparkles, Ticket, Wallet } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { focusRing } from "@/lib/design";
import { api, formatINR, type Budget, type Coupon, type Idea, type Kind, type Recent } from "@/lib/api";
import { CONNECTIONS, PLATFORM_COLOR } from "@/lib/platforms";
import { ProductImage } from "@/components/ui/ProductImage";
import { Skeleton } from "@/components/ui/skeleton";
import { LottiePlayer } from "@/components/ui/LottiePlayer";

const ease = [0.16, 1, 0.3, 1] as const;

/* ---------------- recent comparisons: what you checked, where it was cheapest ---------------- */

const ago = (ts: number) => {
  const m = Math.round((Date.now() / 1000 - ts) / 60);
  return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export function RecentComparisons({ onPick, examples }: { onPick: (kind: Kind, q: string) => void; examples: string[] }) {
  const [items, setItems] = useState<Recent[] | null>(null);
  useEffect(() => { api.recent().then((r) => setItems(r.recent), () => setItems([])); }, []);

  if (items && !items.length) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-border p-6 md:flex-row md:items-center">
        <LottiePlayer path="/animations/delivery-bike.json" className="h-24 w-40 shrink-0" />
        <div className="flex-1">
          <p className="font-heading text-lg font-extrabold">Your comparisons will live here</p>
          <p className="mt-1 text-sm text-muted-foreground">Search once and BiteAhead remembers where it was cheapest, so you can check again in one tap.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {examples.map((x) => (
              <button key={x} type="button" onClick={() => onPick("food", x)}
                className={cn("rounded-full border border-border bg-card px-3 py-1.5 text-sm font-semibold transition hover:border-brand-300", focusRing)}>{x}</button>
            ))}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {(items ?? Array.from({ length: 3 }, () => null)).map((r, i) => (
        <motion.button
          key={r ? `${r.kind}-${r.q}` : i}
          type="button"
          disabled={!r}
          onClick={() => r && onPick(r.kind, r.q)}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08 + i * 0.06, ease }}
          whileHover={{ y: -4 }}
          whileTap={{ scale: 0.98 }}
          className={cn("group flex overflow-hidden rounded-2xl border border-border/60 bg-card text-left shadow-soft transition-shadow hover:shadow-layered", focusRing)}
        >
          <div className={cn("relative w-28 shrink-0 overflow-hidden", r?.kind === "grocery" ? "bg-white" : "bg-muted")}>
            {r ? <ProductImage src={r.image} alt="" rounded="" sizes="112px" className={r.kind === "grocery" ? "object-contain p-2" : ""} /> : <Skeleton className="size-full rounded-none" />}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
            {r ? (
              <>
                <p className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-heading text-base font-extrabold capitalize">{r.q}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{ago(r.when)}</span>
                </p>
                <p className="text-sm text-muted-foreground">Cheapest on <span className="font-bold text-foreground">{r.platform}</span></p>
                <p className="mt-auto flex flex-wrap items-baseline gap-x-2">
                  <span className="font-heading text-xl font-extrabold tabular-nums">{formatINR(r.total)}</span>
                  {r.worst && r.worst > r.total && <span className="text-xs font-bold text-rating">{formatINR(r.worst - r.total)} less than other apps</span>}
                </p>
              </>
            ) : <><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="mt-auto h-6 w-1/3" /></>}
          </div>
        </motion.button>
      ))}
    </div>
  );
}

/* ---------------- sidebar ---------------- */

function Panel({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  return (
    <motion.section
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay, ease }}
      className={cn("shrink-0 overflow-hidden rounded-2xl border border-border/60 bg-card shadow-soft", className)}
    >
      {children}
    </motion.section>
  );
}

export function BudgetCard({ budget }: { budget?: Budget }) {
  const month = new Date().toLocaleString("en-IN", { month: "long" });
  if (!budget?.budget) {
    return (
      <Panel>
        <div className="flex items-center gap-2 bg-[#0b1030] px-5 py-3.5 text-white">
          <Wallet className="size-4" aria-hidden /> <h2 className="font-heading text-base font-extrabold">{month} food budget</h2>
        </div>
        <p className="p-5 text-sm text-muted-foreground">No budget set. Orders placed through BiteAhead still show up here.</p>
      </Panel>
    );
  }
  const used = Math.min(1, budget.spent / budget.budget);
  const over = (budget.left ?? 0) < 0;
  return (
    <Panel>
      <div className="flex items-center justify-between bg-[#0b1030] px-5 py-3.5 text-white">
        <h2 className="flex items-center gap-2 font-heading text-base font-extrabold"><Wallet className="size-4" aria-hidden /> {month} food budget</h2>
        <span className="text-sm text-white/70">{budget.days_left} {budget.days_left === 1 ? "day" : "days"} left</span>
      </div>
      <div className="flex flex-col gap-4 p-5">
        <div className={cn("flex items-center justify-between rounded-xl px-4 py-3.5 text-white", over ? "bg-danger" : "bg-brand-500")}>
          <span className="font-bold">{over ? "Over budget by" : "Left to spend"}</span>
          <span className="font-heading text-3xl font-extrabold tabular-nums">{formatINR(Math.abs(budget.left ?? 0))}</span>
        </div>
        <div>
          <p className="mb-2 text-sm text-muted-foreground">of {formatINR(budget.budget)} this month</p>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <motion.div className={cn("h-full rounded-full", over ? "bg-danger" : "bg-brand-500")}
              initial={{ width: 0 }} animate={{ width: `${used * 100}%` }} transition={{ duration: 0.9, ease }} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-muted/60 px-3.5 py-3">
            <p className="text-xs text-muted-foreground">For today</p>
            <p className="font-heading text-lg font-extrabold tabular-nums">{formatINR(Math.max(0, budget.left ?? 0) / Math.max(1, budget.days_left))}</p>
          </div>
          <div className="rounded-xl bg-muted/60 px-3.5 py-3">
            <p className="text-xs text-muted-foreground">Spent this month</p>
            <p className="font-heading text-lg font-extrabold tabular-nums">{formatINR(budget.spent)}</p>
          </div>
        </div>
      </div>
    </Panel>
  );
}

export function TasteCard({ onSearch }: { onSearch: (kind: Kind, q: string) => void }) {
  const [data, setData] = useState<{ searches: { kind: Kind; q: string }[]; idea: Idea | null } | null>(null);
  useEffect(() => { api.forYou().then(setData, () => setData({ searches: [], idea: null })); }, []);
  return (
    <>
      <Panel delay={0.08}>
        <div className="p-5">
          <h2 className="flex items-center gap-2 font-heading text-base font-extrabold"><History className="size-4 text-brand-500" aria-hidden /> Your taste</h2>
          {!data ? <Skeleton className="mt-3 h-8" /> : data.searches.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {data.searches.map((s) => (
                <motion.button key={`${s.kind}-${s.q}`} type="button" whileTap={{ scale: 0.95 }} onClick={() => onSearch(s.kind, s.q)}
                  className={cn("rounded-full bg-brand-500/10 px-3 py-1.5 text-sm font-bold capitalize text-brand-600 transition hover:bg-brand-500/20", focusRing)}>
                  {s.q}
                </motion.button>
              ))}
            </div>
          ) : <p className="mt-2 text-sm text-muted-foreground">Search a few dishes and what you keep looking for shows up here.</p>}
        </div>
      </Panel>
      {data?.idea && (
        <Panel delay={0.14} className="border-brand-500/25">
          <div className="p-5">
            <h2 className="flex items-center gap-2 font-heading text-base font-extrabold"><Sparkles className="size-4 text-brand-500" aria-hidden /> {data.idea.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{data.idea.why}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {data.idea.items.map((i) => (
                <button key={i} type="button" onClick={() => onSearch("grocery", i)}
                  className={cn("rounded-full bg-brand-500 px-3 py-1.5 text-sm font-bold text-white transition hover:bg-brand-600", focusRing)}>
                  Compare {i}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">An idea from your habits. Ignore it if it&apos;s not for today.</p>
          </div>
        </Panel>
      )}
    </>
  );
}

export function AccountsCard({ connected }: { connected: Record<string, boolean> }) {
  return (
    <Panel delay={0.2}>
      <div className="p-5">
        <h2 className="flex items-center gap-2 font-heading text-base font-extrabold"><PlugZap className="size-4 text-brand-500" aria-hidden /> Ordering accounts</h2>
        <p className="mt-1 text-sm text-muted-foreground">Connected apps show their real bill and can order for you.</p>
        <ul className="mt-3 flex flex-col gap-2">
          {CONNECTIONS.map(({ vertical, key, label, covers }) => (
            <li key={vertical} className="flex items-center justify-between rounded-xl bg-muted/60 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-sm font-bold">
                <span aria-hidden className="size-2.5 rounded-full" style={{ background: PLATFORM_COLOR[label] }} /> {label}
                <span className="font-normal text-muted-foreground">{covers}</span>
              </span>
              {connected[key] ? (
                <span className="flex items-center gap-1 text-sm font-bold text-success"><Check className="size-4" aria-hidden /> Connected</span>
              ) : (
                <a href={api.connectUrl(vertical)} className={cn("rounded-lg bg-brand-500 px-3 py-1 text-sm font-bold text-white hover:bg-brand-600", focusRing)}>Connect</a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

export function CouponsCard({ coupons: given }: { coupons?: Record<string, Coupon[]> }) {
  const [fetched, setFetched] = useState<Record<string, Coupon[]> | null>(null);
  useEffect(() => { if (!given) api.coupons().then(setFetched, () => setFetched({})); }, [given]);
  const coupons = given ?? fetched;
  const all = coupons ? Object.entries(coupons).flatMap(([p, l]) => l.slice(0, 3).map((c) => ({ p, ...c }))) : null;
  return (
    <Panel delay={0.26}>
      <div className="p-5">
        <h2 className="flex items-center gap-2 font-heading text-base font-extrabold"><Ticket className="size-4 text-brand-500" aria-hidden /> Codes people are using today</h2>
        {!all ? <Skeleton className="mt-3 h-24" /> : all.length ? (
          <ul className="mt-3 flex flex-col gap-2">
            {all.map((c) => (
              <li key={`${c.p}-${c.code}`}>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(c.code); toast.success(`Copied ${c.code}`); }}
                  className={cn("flex w-full items-stretch overflow-hidden rounded-xl border border-dashed border-offer-yellow/60 bg-offer-yellow/10 text-left transition hover:bg-offer-yellow/20", focusRing)}>
                  <span className="flex items-center gap-1.5 border-r border-dashed border-offer-yellow/60 px-3 py-2 font-mono text-sm font-bold">{c.code} <Copy className="size-3 opacity-60" aria-hidden /></span>
                  <span className="min-w-0 px-3 py-2 text-xs leading-snug"><span className="block font-bold text-muted-foreground">{c.p}</span><span className="line-clamp-2">{c.offer}</span></span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-muted-foreground">No codes found today.</p>}
        <p className="mt-3 text-xs text-muted-foreground">Found on the web today. The app decides if a code applies to your cart.</p>
      </div>
    </Panel>
  );
}

export function SavingsBurst() {
  return <LottiePlayer path="/animations/coin-drop.json" loop={false} className="size-9" />;
}
