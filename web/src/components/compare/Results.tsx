"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, animate, useMotionValue, useTransform } from "framer-motion";
import { Check, Bike, Copy, ExternalLink, Loader2, MapPin, Phone, ShoppingBag, Star, Ticket, TrendingDown, AlertTriangle, PlugZap } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { focusRing } from "@/lib/design";
import { api, formatINR, type Coupon, type LaneError, type Row } from "@/lib/api";
import { PLATFORM_COLOR, PLATFORM_SOURCE } from "@/lib/platforms";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductImage } from "@/components/ui/ProductImage";
import { LottiePlayer } from "@/components/ui/LottiePlayer";

export interface Lane { platform: string; rows: Row[]; error?: LaneError; done: boolean }

const connectFor = (p: string) => (p === "Instamart" ? "im" : p === "Zomato" ? "zomato" : "food");

function Dot({ platform, className }: { platform: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} style={{ background: PLATFORM_COLOR[platform] ?? "#888" }} />;
}

function RatingPill({ value }: { value: number | string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs font-extrabold text-neutral-900 shadow-soft">
      <span className="inline-flex size-[16px] items-center justify-center rounded-full bg-rating" aria-hidden>
        <Star className="size-2.5 fill-white text-white" strokeWidth={2.6} />
      </span>
      {value}
    </span>
  );
}

/* ---------------- best pick ---------------- */

/** The price rolls to its new value, so a cheaper option arriving mid-search is visible as a change. */
function CountUp({ value }: { value: number }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => formatINR(v));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.8, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [mv, value]);
  return <motion.span>{text}</motion.span>;
}

/** While the search runs: one chip per app, ticking as each answers. */
export function SearchProgress({ lanes }: { lanes: Lane[] }) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-live="polite">
      <span className="text-sm font-semibold text-muted-foreground">Checking</span>
      {lanes.map((l, i) => (
        <motion.span
          key={l.platform}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: i * 0.06, type: "spring", stiffness: 260, damping: 20 }}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition-colors",
            l.done ? (l.error ? "border-border bg-muted text-muted-foreground" : "border-rating/30 bg-rating/10 text-rating") : "border-border bg-card text-foreground"
          )}
        >
          {l.done ? <Check className="size-3" strokeWidth={3} aria-hidden /> : <Loader2 className="size-3 animate-spin" aria-hidden />}
          {l.platform}
        </motion.span>
      ))}
    </div>
  );
}

export function BestPick({ best, worst, query, running, onOrder, budgetLeft }: {
  best: Row | null; worst: Row | null; query: string; running: boolean; onOrder: (r: Row) => void; budgetLeft?: number | null;
}) {
  if (!best) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-border/60 bg-card p-8 text-center shadow-soft">
        <LottiePlayer path="/animations/cooking-pot.json" className="h-28 w-28" />
        <p className="font-heading text-xl font-extrabold">{running ? `Checking every app for ${query}…` : `No prices found for ${query}`}</p>
        <p className="text-sm text-muted-foreground">{running ? "Prices appear below as each app answers." : "Try a simpler name, or connect Swiggy for real bills."}</p>
      </div>
    );
  }
  const dish = ["Swiggy", "Zomato", "Direct pickup"].includes(best.platform);  // food photos fill the frame; packshots sit on white
  const saved = worst && worst.total && best.total && worst.total > best.total ? worst.total - best.total : 0;
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="grid overflow-hidden rounded-2xl border border-border/60 bg-card shadow-layered md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div className={cn("relative aspect-[4/3] md:aspect-auto md:min-h-64", dish ? "bg-muted" : "bg-white")}>
        <ProductImage src={best.image} alt={best.item} rounded="" sizes="(min-width: 768px) 40vw, 100vw" className={dish ? "" : "object-contain p-8"} />
        {dish && <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />}
        {best.rating && <span className="absolute left-3 top-3"><RatingPill value={best.rating} /></span>}
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
          <Dot platform={best.platform} /> {best.platform}{best.via ? ` + ${best.via}` : ""}
        </span>
      </div>
      <div className="flex flex-col gap-3 p-6">
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-brand-500/10 px-2.5 py-0.5 text-xs font-bold text-brand-600">
          <TrendingDown className="size-3.5" aria-hidden /> {running ? "Cheapest so far" : "Cheapest way to get it"}
        </span>
        <div>
          <h2 className="font-heading text-2xl font-extrabold leading-tight tracking-[-0.02em]">{best.item}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {[best.restaurant, best.qty, best.km != null ? `${best.km} km away` : null].filter(Boolean).join(", ")}
          </p>
        </div>
        <p className="font-heading text-5xl font-extrabold leading-none tracking-[-0.03em] tabular-nums">
          <CountUp value={best.total!} />
          <span className="ml-2 align-middle text-sm font-semibold tracking-normal text-muted-foreground">
            {best.estimate ? "estimated" : "real bill"}
          </span>
        </p>
        <AnimatePresence>
          {saved > 0 && (
            <motion.p
              key={Math.round(saved)}
              initial={{ opacity: 0, scale: 0.8, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 18 }}
              className="flex w-fit items-center gap-1 rounded-xl bg-rating/10 py-1 pl-1 pr-3 text-sm font-bold text-rating"
            >
              {!running && <LottiePlayer path="/animations/coin-drop.json" loop={false} className="size-8" />}
              You save {formatINR(saved)} compared with {worst!.platform}
            </motion.p>
          )}
        </AnimatePresence>
        {best.note && <p className="text-sm text-muted-foreground">{best.note}</p>}
        {budgetLeft != null && best.total! > budgetLeft && (
          <p className="flex w-fit items-center gap-1.5 rounded-xl bg-warning/12 px-3 py-2 text-sm font-bold text-warning">
            <AlertTriangle className="size-4" aria-hidden /> This takes you {formatINR(best.total! - Math.max(budgetLeft, 0))} over this month&apos;s budget
          </p>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <RowAction row={best} onOrder={onOrder} big />
        </div>
      </div>
    </motion.article>
  );
}

/* ---------------- lanes ---------------- */

export function PlatformLane({ lane, bestRow, onOrder, index = 0 }: { lane: Lane; bestRow: Row | null; onOrder: (r: Row) => void; index?: number }) {
  const { platform, rows, error, done } = lane;
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 3);
  const low = rows.reduce<number | null>((m, r) => (r.total != null && (m == null || r.total < m) ? r.total : m), null);
  return (
    <motion.section
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { type: "spring", stiffness: 200, damping: 26 }, delay: index * 0.05, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      aria-label={platform}
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-soft",
        rows.includes(bestRow as Row) && "border-rating ring-2 ring-rating"
      )}
    >
      <header className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-heading text-base font-extrabold">
            <Dot platform={platform} /> {platform}
            {rows.includes(bestRow as Row) && <span className="rounded-full bg-rating px-2 py-0.5 text-[11px] font-extrabold text-white">Cheapest</span>}
          </h3>
          <p className="truncate text-xs text-muted-foreground">{PLATFORM_SOURCE[platform]}</p>
        </div>
        {!done ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="loading" />
        ) : low != null ? (
          <p className="text-right font-heading text-2xl font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            <span className="block text-[11px] font-semibold tracking-normal text-muted-foreground">from</span>{formatINR(low)}
          </p>
        ) : null}
      </header>

      {!done ? (
        <div className="flex flex-col gap-3 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
      ) : error ? (
        <div className={cn("flex flex-1 items-start gap-3 px-4 py-4 text-sm", !error.reconnect && "bg-danger/5")}>
          {error.reconnect ? <PlugZap className="mt-0.5 size-4 shrink-0 text-brand-500" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />}
          <div className="flex flex-1 flex-col gap-2">
            <span>{friendly(error)}</span>
            {error.reconnect && (
              <a href={api.connectUrl(connectFor(platform))} className={cn("w-fit rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-bold text-white hover:bg-brand-600", focusRing)}>
                Connect {platform}
              </a>
            )}
          </div>
        </div>
      ) : rows.length === 0 ? (
        <p className="flex-1 px-4 py-4 text-sm text-muted-foreground">No matching item on {platform}.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/70">
          {shown.map((r, i) => <OptionRow key={`${r.item}-${i}`} row={r} best={r === bestRow} onOrder={onOrder} />)}
          {rows.length > 3 && (
            <li>
              <button type="button" onClick={() => setAll(!all)} className={cn("w-full px-4 py-2.5 text-sm font-bold text-brand-600 hover:bg-muted/50", focusRing)}>
                {all ? "Show fewer" : `Show ${rows.length - 3} more`}
              </button>
            </li>
          )}
        </ul>
      )}
    </motion.section>
  );
}

function friendly(e: LaneError) {
  if (/403|limit/i.test(e.error)) return "Scrapingdog credits ran out. Add a key with credits to .env.";
  if (/429/.test(e.error)) return "Too many lookups at once. Search again in a moment.";
  if (/expired/i.test(e.error)) return "Your login expired. Connect again to see the real bill.";
  return e.error;
}

function OptionRow({ row, best, onOrder }: { row: Row; best: boolean; onOrder: (r: Row) => void }) {
  const out = row.in_stock === false;
  return (
    <motion.li
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className={cn("flex flex-col gap-2.5 px-4 py-3", best && "bg-rating/5", out && "opacity-70")}
    >
      <div className="flex items-center gap-3">
        <div className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-white">
          <ProductImage src={row.image} alt="" rounded="" sizes="56px" className="object-contain p-1" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-bold leading-snug">{row.item}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {row.restaurant && <span className="truncate">{row.restaurant}</span>}
            {row.qty && <span>{row.qty}</span>}
            {row.rating && <span className="inline-flex items-center gap-0.5 font-bold text-rating"><Star className="size-3 fill-current" aria-hidden />{row.rating}</span>}
            {row.km != null && row.platform === "Famous in town" && <span>{row.km} km</span>}
            {row.open_state && <span className={/open/i.test(row.open_state) && !/closed/i.test(row.open_state) ? "text-success" : ""}>{row.open_state}</span>}
            {row.usual && <span className="rounded-full bg-brand-500/10 px-1.5 font-bold text-brand-600">Your usual</span>}
            {out && <span className="font-bold text-warning">Out of stock nearby</span>}
          </p>
        </div>
        {(row.platform !== "Famous in town" || row.price_range) && <div className="shrink-0 text-right">
          <p className="font-heading text-lg font-extrabold leading-none tabular-nums">{row.total != null ? formatINR(row.total) : row.price_range || "—"}</p>
          {row.mrp && row.total && row.mrp > row.total ? (
            <p className="text-xs text-muted-foreground line-through tabular-nums">{formatINR(row.mrp)}</p>
          ) : (
            <p className="text-[11px] text-muted-foreground">{row.platform === "Famous in town" ? "per person" : row.total == null ? "not listed" : row.estimate ? "est." : "real bill"}</p>
          )}
        </div>}
      </div>
      {row.platform === "Direct pickup" || row.platform === "Famous in town" ? <PickupDetails row={row} /> : row.note && <p className="line-clamp-2 text-xs text-muted-foreground">{row.note}</p>}
      <RowAction row={row} onOrder={onOrder} />
    </motion.li>
  );
}

function PickupDetails({ row }: { row: Row }) {
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      {row.via && <p className="flex items-center gap-1.5 font-semibold text-foreground"><Bike className="size-3.5 text-brand-500" aria-hidden /> {row.note}</p>}
      {row.address && <p className="flex items-start gap-1.5 text-muted-foreground"><MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span className="line-clamp-2">{row.address}</span></p>}
      {row.phone && <a href={`tel:${row.phone}`} className="flex items-center gap-1.5 font-semibold text-brand-600 hover:underline"><Phone className="size-3.5" aria-hidden /> {row.phone}</a>}
      {row.reviews?.slice(0, 1).map((r, i) => (
        <blockquote key={i} className="rounded-lg bg-muted/60 px-2.5 py-2 text-muted-foreground">
          <span className="font-bold text-foreground">{"★".repeat(Math.round(r.rating || 0))}</span> “{r.text}” <span className="opacity-70">({r.when})</span>
        </blockquote>
      ))}
    </div>
  );
}

function RowAction({ row, onOrder, big }: { row: Row; onOrder: (r: Row) => void; big?: boolean }) {
  if (row.order) {
    return (
      <Button size={big ? "lg" : "default"} onClick={() => onOrder(row)} className={cn(!big && "w-full")}>
        <ShoppingBag className="size-4" aria-hidden /> Order on {row.platform}
      </Button>
    );
  }
  if (!row.link) return null;
  const label = row.platform === "Direct pickup" ? `Book ${row.via?.split(" ")[0] ?? "rider"}`
    : row.platform === "Famous in town" ? "Open in Google Maps" : `Open ${row.platform}`;
  return (
    <a
      href={row.link}
      onClick={() => api.opened(row)}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-card font-semibold text-foreground transition hover:bg-muted/50",
        big ? "h-11 px-4" : "h-8 w-full px-2.5 text-sm",
        focusRing
      )}
    >
      {label} <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

/* ---------------- coupons ---------------- */

export function CouponStrip({ coupons }: { coupons: Record<string, Coupon[]> }) {
  const all = Object.entries(coupons).flatMap(([p, list]) => list.slice(0, 5).map((c) => ({ p, ...c })));
  if (!all.length) return null;
  return (
    <section aria-label="Coupon codes" className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 font-heading text-lg font-extrabold"><Ticket className="size-5 text-brand-500" aria-hidden /> Codes people are using today</h3>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {all.map((c) => (
          <button
            key={`${c.p}-${c.code}`}
            type="button"
            onClick={() => { navigator.clipboard?.writeText(c.code); toast.success(`Copied ${c.code}`); }}
            className={cn("flex shrink-0 items-stretch overflow-hidden rounded-xl border border-offer-yellow/40 bg-offer-yellow/10 text-left transition hover:bg-offer-yellow/20", focusRing)}
          >
            <span className="flex items-center gap-1.5 border-r-2 border-dashed border-offer-yellow/50 px-3 py-2 font-mono text-sm font-bold">
              {c.code} <Copy className="size-3.5 opacity-60" aria-hidden />
            </span>
            <span className="max-w-[220px] px-3 py-2 text-xs leading-snug">
              <span className="flex items-center gap-1 font-semibold text-muted-foreground"><Dot platform={c.p} className="size-2" /> {c.p}</span>
              {c.offer}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------------- order sheet ---------------- */

export function OrderSheet({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const [state, setState] = useState<"idle" | "building" | "ready" | "placing" | "placed" | "error">("idle");
  const [lines, setLines] = useState<[string, number][]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {  // a new order request: build its cart and show the bill
    if (!row?.order) return;
    let live = true;
    queueMicrotask(() => live && setState("building"));
    api.order(orderPayload(row)).then(
      (r) => { if (live) { setLines(billLines(r.cart)); setState("ready"); } },
      (e) => { if (live) { setMsg(e.message); setState("error"); } }
    );
    return () => { live = false; };
  }, [row]);

  const place = async () => {
    setState("placing");
    try {
      const r = await api.order(orderPayload(row!), true);
      setMsg(r.placed?.message || `${row!.platform} confirmed your order.`);
      setState("placed");
    } catch (e) { setMsg((e as Error).message); setState("error"); }
  };
  const close = () => { setState("idle"); onClose(); };

  return (
    <AnimatePresence>
      {row && (
        <motion.div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-title"
            onClick={(e) => e.stopPropagation()}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="w-full max-w-md rounded-t-2xl border border-border bg-card p-6 shadow-layered md:rounded-2xl"
          >
            <h2 id="order-title" className="font-heading text-2xl font-extrabold tracking-[-0.02em]">
              {state === "building" ? "Building your cart…" : state === "placed" ? "Order placed" : state === "error" ? "That didn't work" : `Order on ${row.platform}`}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{row.item}{row.restaurant ? ` from ${row.restaurant}` : ""}</p>

            {state === "building" && <LottiePlayer path="/animations/cooking-pot.json" className="mx-auto my-4 h-28 w-28" />}
            {(state === "ready" || state === "placing") && (
              <>
                <ul className="my-4 divide-y divide-dashed divide-border border-y border-dashed border-border text-sm">
                  {lines.length ? lines.map(([k, v]) => (
                    <li key={k} className={cn("flex justify-between py-2", /to.?pay|grand|total/i.test(k) && "text-base font-extrabold")}>
                      <span className="capitalize">{k}</span><span className="tabular-nums">{formatINR(v)}</span>
                    </li>
                  )) : <li className="py-2 text-muted-foreground">Cart updated. Check the bill in the {row.platform} app.</li>}
                </ul>
                <p className="mb-4 text-xs text-muted-foreground">Cash on delivery. Nothing is ordered until you tap Place order.</p>
              </>
            )}
            {state === "placed" && <><LottiePlayer path="/animations/delivery-bike.json" loop={false} className="mx-auto my-2 h-32 w-full" /><p className="mb-4 font-semibold text-rating">{msg}</p></>}
            {state === "error" && <p className="my-4 text-sm text-danger">{msg}</p>}

            <div className="flex justify-end gap-2">
              <Button variant="outline" size="lg" onClick={close}>{state === "placed" ? "Done" : "Not now"}</Button>
              {(state === "ready" || state === "placing") && (
                <Button size="lg" onClick={place} disabled={state === "placing"}>
                  {state === "placing" ? <Loader2 className="size-4 animate-spin" /> : "Place order"}
                </Button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The order plus what it is and costs, so a placed order counts toward the budget and the learning. */
const orderPayload = (r: Row) => ({ ...r.order!, item: r.item, restaurant: r.restaurant ?? "", amount: r.total ?? 0 });

/** Pull the rupee lines (items, fees, taxes, to pay) out of whatever shape the cart came back in. */
function billLines(cart: unknown): [string, number][] {
  const out: [string, number][] = [];
  const seen = new Set<string>();
  const walk = (o: unknown, k: string) => {
    if (o && typeof o === "object") return Object.entries(o).forEach(([kk, v]) => walk(v, kk));
    if (typeof o === "number" && /total|to_?pay|fee|charge|tax|gst|discount/i.test(k) && !seen.has(k)) {
      seen.add(k);
      out.push([k.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), o]);
    }
  };
  walk(cart, "");
  return out;
}
