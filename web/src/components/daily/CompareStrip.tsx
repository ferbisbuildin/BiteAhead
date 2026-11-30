"use client";

import { motion } from "framer-motion";
import { ExternalLink, Phone } from "lucide-react";
import type { CardCompare, CompareOption } from "@/lib/types";
import { cn } from "@/lib/utils";
import { focusRing } from "@/lib/design";
import { formatINR } from "@/components/dish/dish-helpers";

/** The card's dish on Zomato, picked up direct with a rider, and from a well-rated local place.
 *  Swiggy's own bill (fees + best coupon) is fetched live when the user taps order. */
export function CompareStrip({ swiggyPrice, data }: { swiggyPrice: number; data: CardCompare | null }) {
  if (data === null)
    return (
      <div className="flex flex-col gap-1.5 rounded-xl border border-dashed border-border/80 p-2.5" aria-live="polite">
        <p className="text-[11px] font-semibold text-muted-foreground">Checking Zomato, pickup and local places…</p>
        {[0, 1].map((i) => (
          <div key={i} className="h-8 animate-pulse rounded-lg bg-muted/70" />
        ))}
      </div>
    );
  const priced = [data.zomato, data.direct].filter((o): o is CompareOption => !!o && typeof o.total === "number");
  // "lowest" only when it beats Swiggy's menu price: Swiggy's own fees only add to that
  const best = priced.length ? Math.min(...priced.map((o) => o.total as number)) : null;
  const low = best !== null && best < swiggyPrice ? best : null;
  const z = data.zomato;
  const d = data.direct;
  const l = data.local;
  return (
    <section aria-label="Other ways to get this" className="overflow-hidden rounded-xl border border-border/70">
      <header className="flex items-baseline justify-between gap-2 bg-muted/50 px-3 py-1.5">
        <span className="text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">Elsewhere</span>
        <span className="text-[10px] font-semibold text-muted-foreground">via Scrapingdog</span>
      </header>
      <motion.ul
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.06 } } }}
        className="flex flex-col divide-y divide-border/70 text-[13px]"
      >
        <Row name="Swiggy" price={formatINR(swiggyPrice)} context="Menu price" detail="Fees and best coupon at checkout" />
        {z && (
          <Row
            name="Zomato"
            price={formatINR(z.total ?? 0)}
            est
            lowest={z.total === low}
            context={z.similar ? `Similar at ${z.restaurant ?? "another place"}` : "Same restaurant"}
            detail={
              `${formatINR(z.item_price ?? 0)} + ${formatINR(z.fees ?? 0)} fees` +
              (z.coupon && z.coupon_off ? ` − ${formatINR(z.coupon_off)} ${z.coupon}` : "")
            }
            href={z.link ?? undefined}
          />
        )}
        {d && (
          <Row
            name="Pickup"
            price={formatINR(d.total ?? 0)}
            est
            lowest={d.total === low}
            context={`${d.via ?? "Rider"}${d.km ? ` · ${d.km} km` : ""}`}
            detail={`${formatINR(d.item_price ?? 0)} counter + ${formatINR(d.fees ?? 0)} rider`}
            phone={d.phone}
          />
        )}
        {l && (
          <Row
            name={l.item ?? "Local place"}
            price="Call"
            context={["Local, not on apps", l.km && `${l.km} km`].filter(Boolean).join(" · ")}
            detail={l.rating ? `★ ${l.rating}${l.reviews_count ? ` from ${l.reviews_count.toLocaleString("en-IN")} reviews` : ""}` : ""}
            phone={l.phone}
          />
        )}
      </motion.ul>
    </section>
  );
}

function Row({
  name,
  price,
  context,
  detail,
  est,
  lowest,
  href,
  phone,
}: {
  name: string;
  price: string;
  context: string;
  detail: string;
  est?: boolean;
  lowest?: boolean;
  href?: string;
  phone?: string | null;
}) {
  const action = href ?? (phone ? `tel:${phone.replace(/\s/g, "")}` : undefined);
  const priceEl = (
    <span className={cn("inline-flex shrink-0 items-center gap-1 font-extrabold tabular-nums", lowest && "text-brand-600 dark:text-brand-400")}>
      {phone && !href && <Phone className="size-3" aria-hidden />}
      {price}
      {href && <ExternalLink className="size-3 opacity-60" aria-hidden />}
    </span>
  );
  return (
    <motion.li
      variants={{ hidden: { opacity: 0, y: 4 }, show: { opacity: 1, y: 0 } }}
      className={cn("relative px-3 py-2", lowest && "bg-brand-500/8")}
    >
      {lowest && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-brand-500" />}
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate font-semibold" title={name}>
          {name}
        </span>
        {action ? (
          <a href={action} target={href ? "_blank" : undefined} rel="noreferrer" className={cn(focusRing, "rounded hover:underline")}>
            {priceEl}
          </a>
        ) : (
          priceEl
        )}
      </div>
      <div className="mt-0.5 flex items-baseline justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="min-w-0 truncate" title={context}>
          {context}
        </span>
        {(lowest || est) && (
          <span className={cn("shrink-0 font-semibold", lowest && "text-brand-600 dark:text-brand-400")}>
            {lowest ? "lowest" : "est."}
          </span>
        )}
      </div>
      {detail && <p className="text-[11px] leading-snug text-muted-foreground/80">{detail}</p>}
    </motion.li>
  );
}
