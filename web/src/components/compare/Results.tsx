"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, animate, useMotionValue, useTransform } from "framer-motion";
import {
  AlertTriangle, Bike, Check, ExternalLink, Loader2, MapPin, Phone, PlugZap, ShoppingBag, Sparkles, Star,
  Ticket, TrendingDown, Trophy, Wallet,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { focusRing } from "@/lib/design";
import { api, formatINR, type LaneError, type Row } from "@/lib/api";
import { PLATFORM_COLOR, PLATFORM_SOURCE } from "@/lib/platforms";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductImage } from "@/components/ui/ProductImage";
import { LottiePlayer } from "@/components/ui/LottiePlayer";

export interface Lane { platform: string; rows: Row[]; error?: LaneError; done: boolean }

const ease = [0.16, 1, 0.3, 1] as const;
const FOODISH = ["Swiggy", "Zomato", "Direct pickup", "Famous in town"];
const connectFor = (p: string) => (p === "Zomato" ? "zomato" : "swiggy");

function Dot({ platform, className }: { platform: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} style={{ background: PLATFORM_COLOR[platform] ?? "#888" }} />;
}

function RatingPill({ value }: { value: number | string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs font-extrabold text-neutral-900 shadow-soft">
      <span className="inline-flex size-[18px] items-center justify-center rounded-full bg-rating" aria-hidden>
        <Star className="size-2.5 fill-white text-white" strokeWidth={2.6} />
      </span>
      {value}
    </span>
  );
}

/** The price rolls to its new value, so a cheaper option arriving mid-search reads as a change. */
function CountUp({ value }: { value: number }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => formatINR(v));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.8, ease });
    return () => c.stop();
  }, [mv, value]);
  return <motion.span>{text}</motion.span>;
}

/* ---------------- progress while searching ---------------- */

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
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors",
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

/* ---------------- the answer ---------------- */

export function BestPick({ best, worst, query, running, onOrder, budgetLeft, appsAnswered }: {
  best: Row | null; worst: Row | null; query: string; running: boolean; onOrder: (r: Row) => void;
  budgetLeft?: number | null; appsAnswered: number;
}) {
  if (!best) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-border/60 bg-card p-10 text-center shadow-soft">
        <LottiePlayer path="/animations/cooking-pot.json" className="h-28 w-28" />
        <p className="font-heading text-xl font-extrabold">{running ? `Asking every app about ${query}…` : `No prices found for ${query}`}</p>
        <p className="text-sm text-muted-foreground">{running ? "Prices appear as each app answers." : "Try a simpler name, or connect Swiggy for its real bill."}</p>
      </div>
    );
  }
  const dish = FOODISH.includes(best.platform);
  const saved = worst?.total && best.total && worst.total > best.total ? worst.total - best.total : 0;
  const over = budgetLeft != null && best.total! > budgetLeft;
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease }}
      className="grid overflow-hidden rounded-2xl bg-[#0b1030] text-white shadow-layered md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div className={cn("relative aspect-[4/3] md:aspect-auto md:min-h-72", dish ? "bg-neutral-800" : "bg-white")}>
        <AnimatePresence mode="popLayout">
          <motion.div key={best.image ?? best.item} className="absolute inset-0" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
            <ProductImage src={best.image} alt={best.item} rounded="" sizes="(min-width: 768px) 40vw, 100vw" className={dish ? "" : "object-contain p-10"} />
          </motion.div>
        </AnimatePresence>
        {best.rating && <span className="absolute left-3 top-3"><RatingPill value={best.rating} /></span>}
      </div>
      <div className="flex flex-col gap-4 p-6 md:p-8">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-500 px-3 py-1 text-xs font-extrabold">
          <Trophy className="size-3.5" aria-hidden /> {running ? "Cheapest so far" : `Cheapest of ${appsAnswered} apps`}
        </span>
        <div>
          <h2 className="font-heading text-2xl font-extrabold leading-tight tracking-[-0.02em] md:text-3xl">{best.item}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-white/70">
            <Dot platform={best.platform} /> {best.platform}{best.via ? ` + ${best.via}` : ""}
            {[best.restaurant, best.qty, best.km != null ? `${best.km} km` : null].filter(Boolean).map((x) => <span key={String(x)}>· {x}</span>)}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
          <p className="font-heading text-6xl font-extrabold leading-none tracking-[-0.03em] tabular-nums"><CountUp value={best.total!} /></p>
          {best.before && best.before > best.total! && <p className="pb-1 text-xl font-bold text-white/50 line-through tabular-nums">{formatINR(best.before)}</p>}
          <p className="pb-1.5 text-sm font-semibold text-white/60">{best.estimate ? "estimated" : "real bill"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {best.coupon && (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-offer-yellow px-3 py-1.5 text-sm font-extrabold text-neutral-900">
              <Ticket className="size-4" aria-hidden /> {best.coupon}{best.coupon_off ? ` saves ${formatINR(best.coupon_off)}` : ""}{best.estimate ? "" : ", applied"}
            </span>
          )}
          <AnimatePresence>
            {saved > 0 && (
              <motion.span
                key={Math.round(saved)}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", stiffness: 320, damping: 18 }}
                className="inline-flex items-center gap-1 rounded-xl bg-rating py-1 pl-1 pr-3 text-sm font-extrabold"
              >
                {!running ? <LottiePlayer path="/animations/coin-drop.json" loop={false} className="size-7" /> : <TrendingDown className="ml-1.5 size-4" aria-hidden />}
                {formatINR(saved)} less than {worst!.platform}
              </motion.span>
            )}
          </AnimatePresence>
          {over && (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-warning px-3 py-1.5 text-sm font-extrabold text-neutral-900">
              <Wallet className="size-4" aria-hidden /> {formatINR(best.total! - Math.max(budgetLeft!, 0))} over budget
            </span>
          )}
        </div>
        {best.note && <p className="text-sm text-white/60">{best.note}</p>}
        <div className="mt-auto"><RowAction row={best} onOrder={onOrder} big /></div>
      </div>
    </motion.article>
  );
}

/* ---------------- one section per app ---------------- */

export function PlatformSection({ lane, bestRow, onOrder, index = 0 }: { lane: Lane; bestRow: Row | null; onOrder: (r: Row) => void; index?: number }) {
  const { platform, rows, error, done } = lane;
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 4);
  const low = rows.reduce<number | null>((m, r) => (r.total != null && (m == null || r.total < m) ? r.total : m), null);
  return (
    <motion.section
      layout
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { type: "spring", stiffness: 180, damping: 26 }, delay: index * 0.05, duration: 0.5, ease }}
      aria-label={platform}
      className="flex flex-col gap-4"
    >
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border pb-3">
        <h3 className="flex items-center gap-2.5 font-heading text-2xl font-extrabold tracking-[-0.02em]">
          <Dot platform={platform} className="size-3" /> {platform}
        </h3>
        <span className="text-sm text-muted-foreground">{PLATFORM_SOURCE[platform]}</span>
        <span className="ml-auto text-sm font-bold">
          {!done ? <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-label="loading" /> asking</span>
            : low != null ? <>from <span className="font-heading text-lg tabular-nums">{formatINR(low)}</span></> : null}
        </span>
      </header>

      {!done ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-80 rounded-2xl" />)}</div>
      ) : error ? (
        <div className={cn("flex flex-wrap items-center gap-3 rounded-2xl border px-5 py-4 text-sm", error.reconnect ? "border-brand-500/25 bg-brand-500/5" : "border-danger/30 bg-danger/5")}>
          {error.reconnect ? <PlugZap className="size-5 shrink-0 text-brand-500" aria-hidden /> : <AlertTriangle className="size-5 shrink-0 text-danger" aria-hidden />}
          <span className="flex-1">{friendly(error)}</span>
          {error.reconnect && <a href={api.connectUrl(connectFor(platform))} className={cn("rounded-lg bg-brand-500 px-4 py-2 font-bold text-white hover:bg-brand-600", focusRing)}>Connect {platform}</a>}
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-5 py-4 text-sm text-muted-foreground">No matching item on {platform}.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {shown.map((r, i) => <OptionCard key={`${r.item}-${i}`} row={r} best={r === bestRow} onOrder={onOrder} i={i} />)}
          </div>
          {rows.length > 4 && (
            <button type="button" onClick={() => setAll(!all)} className={cn("w-fit text-sm font-bold text-brand-600 hover:underline", focusRing)}>
              {all ? "Show fewer" : `Show ${rows.length - 4} more from ${platform}`}
            </button>
          )}
        </>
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

function badge(row: Row, best: boolean): { text: string; cls: string; icon: typeof Star } | null {
  if (best) return { text: "Cheapest", cls: "bg-rating/12 text-rating", icon: Trophy };
  if (row.usual) return { text: "Your usual", cls: "bg-offer-yellow/20 text-amber-700 dark:text-offer-yellow", icon: Star };
  if (row.coupon) return { text: row.estimate ? `With ${row.coupon}` : `${row.coupon} applied`, cls: "bg-brand-500/10 text-brand-600", icon: Ticket };
  if (!row.estimate) return { text: "Real bill", cls: "bg-success/12 text-success", icon: Check };
  return null;
}

function OptionCard({ row, best, onOrder, i }: { row: Row; best: boolean; onOrder: (r: Row) => void; i: number }) {
  const dish = FOODISH.includes(row.platform);
  const out = row.in_stock === false;
  const b = badge(row, best);
  const famous = row.platform === "Famous in town";
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: i * 0.06, ease }}
      whileHover={{ y: -4 }}
      className={cn(
        "group/opt flex h-full flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-soft transition-shadow hover:shadow-layered",
        best && "border-rating ring-2 ring-rating",
        out && "opacity-70"
      )}
    >
      <div className={cn("relative aspect-[4/3] overflow-hidden", dish ? "bg-muted" : "bg-white")}>
        <div className="absolute inset-0 transition-transform duration-500 ease-out group-hover/opt:scale-105">
          <ProductImage src={row.image} alt={row.item} rounded="" sizes="(min-width: 1024px) 18vw, 50vw" className={dish ? "" : "object-contain p-5"} />
        </div>
        {dish && <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 to-transparent" />}
        {row.rating && <span className="absolute left-2.5 top-2.5"><RatingPill value={row.rating} /></span>}
        {(row.total != null || row.price_range) && (
          <div className={cn("absolute bottom-2.5 right-3 text-right", !dish && "rounded-lg bg-[#0b1030]/85 px-2 py-1")}>
            {row.before && row.before > (row.total ?? 0) && <p className="text-xs font-bold text-white/70 line-through tabular-nums">{formatINR(row.before)}</p>}
            <p className="font-heading text-2xl font-extrabold leading-none tracking-[-0.02em] text-white tabular-nums">
              {row.total != null ? formatINR(row.total) : row.price_range}
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        {b && (
          <span className={cn("inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold", b.cls)}>
            <b.icon className="size-3" aria-hidden /> {b.text}
          </span>
        )}
        <div>
          <h4 className="line-clamp-2 font-heading text-[16px] font-extrabold leading-snug">{row.item}</h4>
          <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">
            {[row.restaurant, row.qty, row.km != null ? `${row.km} km` : null].filter(Boolean).join(" · ") || row.platform}
          </p>
        </div>
        {out && <span className="w-fit rounded bg-warning/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-warning">Out of stock nearby</span>}
        <Bill row={row} />
        {(row.platform === "Direct pickup" || famous) ? <PickupDetails row={row} /> : !row.fees && row.note && (
          <p className="flex items-start gap-1.5 text-[13px] leading-snug text-muted-foreground">
            <Sparkles className="mt-0.5 size-3.5 shrink-0 text-brand-500" aria-hidden /> <span className="line-clamp-3">{row.note}</span>
          </p>
        )}
        <div className="mt-auto flex flex-col gap-2 pt-1">
          <RowAction row={row} onOrder={onOrder} />
        </div>
      </div>
    </motion.article>
  );
}

/** item + fees - coupon = you pay: the one number to compare across apps, with its working shown. */
function Bill({ row }: { row: Row }) {
  if (row.total == null || row.item_price == null || row.fees == null) return null;
  const lines: [string, number, string?][] = [
    [row.platform === "Direct pickup" ? "At the counter" : "Item", row.item_price],
    [row.platform === "Direct pickup" ? `${row.via ?? "Rider"}` : "Delivery, fees, tax", row.fees],
  ];
  if (row.coupon) lines.push([`Coupon ${row.coupon}`, -(row.coupon_off ?? 0), "text-rating"]);
  return (
    <dl className="rounded-xl bg-muted/60 px-3 py-2 text-[13px]">
      {lines.map(([k, v, cls]) => (
        <div key={k} className={cn("flex justify-between gap-2 py-0.5", cls)}>
          <dt className="truncate text-muted-foreground">{k}</dt>
          <dd className="font-semibold tabular-nums">{v < 0 ? "−" : ""}{formatINR(Math.abs(v))}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-2 border-t border-dashed border-border pt-1.5 font-extrabold">
        <dt>You pay{row.estimate ? " (est.)" : ""}</dt><dd className="tabular-nums">{formatINR(row.total)}</dd>
      </div>
    </dl>
  );
}

function PickupDetails({ row }: { row: Row }) {
  return (
    <div className="flex flex-col gap-1.5 text-[13px]">
      {row.via && <p className="flex items-start gap-1.5 font-semibold"><Bike className="mt-0.5 size-3.5 shrink-0 text-brand-500" aria-hidden /> {row.km} km by {row.via}, booked by you</p>}
      {row.open_state && <p className={cn("font-semibold", /open/i.test(row.open_state) && !/closed/i.test(row.open_state) ? "text-success" : "text-muted-foreground")}>{row.open_state}</p>}
      {row.address && <p className="flex items-start gap-1.5 text-muted-foreground"><MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span className="line-clamp-2">{row.address}</span></p>}
      {row.phone && <a href={`tel:${row.phone}`} className="flex items-center gap-1.5 font-semibold text-brand-600 hover:underline"><Phone className="size-3.5" aria-hidden /> {row.phone}</a>}
      {row.reviews?.slice(0, 1).map((r, i) => (
        <blockquote key={i} className="line-clamp-3 rounded-lg bg-muted/60 px-2.5 py-2 text-muted-foreground">
          <span className="font-bold text-foreground">{r.rating}★</span> “{r.text}”
        </blockquote>
      ))}
    </div>
  );
}

function RowAction({ row, onOrder, big }: { row: Row; onOrder: (r: Row) => void; big?: boolean }) {
  if (row.order) {
    return (
      <Button size="lg" onClick={() => onOrder(row)} className={cn("w-full text-base", big && "md:w-fit md:px-8")}>
        <ShoppingBag className="size-4" aria-hidden /> Order on {row.platform}
      </Button>
    );
  }
  if (!row.link) return null;
  const label = row.platform === "Direct pickup" ? `Book ${row.via?.split(" ")[0] ?? "rider"}`
    : row.platform === "Famous in town" ? "Open in Maps" : `Open ${row.platform}`;
  return (
    <a
      href={row.link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => api.opened(row)}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-1.5 rounded-lg px-4 font-bold transition",
        big ? "bg-white text-[#0b1030] hover:bg-white/90 md:w-fit md:px-8" : "w-full border border-border bg-card text-foreground hover:bg-muted/60",
        focusRing
      )}
    >
      {label} <ExternalLink className="size-4" aria-hidden />
    </a>
  );
}

/* ---------------- order sheet ---------------- */

export function OrderSheet({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const [state, setState] = useState<"idle" | "building" | "ready" | "placing" | "placed" | "error">("idle");
  const [lines, setLines] = useState<[string, number][]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {  // a new order request: build its cart (with the best coupon) and show the bill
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
        <motion.div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 backdrop-blur-sm md:items-center md:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-title"
            onClick={(e) => e.stopPropagation()}
            initial={{ y: 60, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="w-full max-w-md overflow-hidden rounded-t-2xl border border-border bg-card shadow-layered md:rounded-2xl"
          >
            <div className="bg-[#0b1030] px-6 py-5 text-white">
              <h2 id="order-title" className="font-heading text-2xl font-extrabold tracking-[-0.02em]">
                {state === "building" ? "Building your cart…" : state === "placed" ? "Order placed" : state === "error" ? "That didn't work" : `Order on ${row.platform}`}
              </h2>
              <p className="mt-1 text-sm text-white/70">{row.item}{row.restaurant ? ` from ${row.restaurant}` : ""}{row.coupon ? `, with ${row.coupon}` : ""}</p>
            </div>
            <div className="p-6">
              {state === "building" && <LottiePlayer path="/animations/cooking-pot.json" className="mx-auto h-28 w-28" />}
              {(state === "ready" || state === "placing") && (
                <>
                  <ul className="mb-4 divide-y divide-dashed divide-border text-sm">
                    {lines.length ? lines.map(([k, v]) => (
                      <li key={k} className={cn("flex justify-between py-2", /to.?pay|grand/i.test(k) && "text-base font-extrabold")}>
                        <span className="capitalize">{k}</span><span className="tabular-nums">{/discount/i.test(k) ? "−" : ""}{formatINR(v)}</span>
                      </li>
                    )) : <li className="py-2 text-muted-foreground">Cart updated. Check the bill in the {row.platform} app.</li>}
                  </ul>
                  <p className="mb-4 text-xs text-muted-foreground">Cash on delivery. Nothing is ordered until you tap Place order.</p>
                </>
              )}
              {state === "placed" && <><LottiePlayer path="/animations/delivery-bike.json" loop={false} className="mx-auto h-32 w-full" /><p className="mb-4 font-semibold text-success">{msg}</p></>}
              {state === "error" && <p className="mb-4 text-sm text-danger">{msg}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="lg" onClick={close}>{state === "placed" ? "Done" : "Not now"}</Button>
                {(state === "ready" || state === "placing") && (
                  <Button size="lg" onClick={place} disabled={state === "placing"}>
                    {state === "placing" ? <Loader2 className="size-4 animate-spin" /> : "Place order"}
                  </Button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The order plus what it is and costs, so a placed order counts toward the budget and the learning. */
const orderPayload = (r: Row) => ({ ...r.order!, item: r.item, restaurant: r.restaurant ?? "", amount: r.total ?? 0 });

/** Pull the rupee lines (items, fees, taxes, discount, to pay) out of whatever shape the cart came back in. */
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
