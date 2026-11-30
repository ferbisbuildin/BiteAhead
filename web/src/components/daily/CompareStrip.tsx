"use client";

import { motion } from "framer-motion";
import { Bike, ExternalLink, MapPin, Phone, Star } from "lucide-react";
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
        <p className="text-[11px] font-semibold text-muted-foreground">Comparing Zomato, pickup and local places…</p>
        {[0, 1].map((i) => (
          <div key={i} className="h-7 animate-pulse rounded-lg bg-muted/70" />
        ))}
      </div>
    );
  const priced = [data.zomato, data.direct].filter((o): o is CompareOption => !!o && typeof o.total === "number");
  const low = priced.length ? Math.min(...priced.map((o) => o.total as number)) : null;
  return (
    <motion.ul
      initial="hidden"
      animate="show"
      variants={{ show: { transition: { staggerChildren: 0.07 } } }}
      className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70 text-[13px]"
      aria-label="Other ways to get this"
    >
      <Row
        label="Swiggy"
        sub="This card · fees and the best coupon are applied when you order"
        price={formatINR(swiggyPrice)}
        priceNote="menu"
      />
      {data.zomato && (
        <Row
          label={data.zomato.similar ? "Zomato · similar" : "Zomato · same place"}
          sub={
            (data.zomato.similar ? `${data.zomato.item} at ${data.zomato.restaurant} · ` : "") +
            breakdown(data.zomato)
          }
          price={formatINR(data.zomato.total ?? 0)}
          priceNote="est."
          lowest={data.zomato.total === low}
          href={data.zomato.link ?? undefined}
        />
      )}
      {data.direct && (
        <Row
          label={
            <span className="inline-flex items-center gap-1">
              <Bike className="size-3.5" aria-hidden /> Pickup · {data.direct.via}
            </span>
          }
          sub={`${formatINR(data.direct.item_price ?? 0)} at the counter + ${formatINR(data.direct.fees ?? 0)} rider${
            data.direct.km ? ` · ${data.direct.km} km` : ""
          }`}
          price={formatINR(data.direct.total ?? 0)}
          priceNote="est."
          lowest={data.direct.total === low}
          phone={data.direct.phone}
        />
      )}
      {data.local && (
        <Row
          label={
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden /> Local · {data.local.item}
            </span>
          }
          sub={[
            data.local.rating && `★ ${data.local.rating}${data.local.reviews_count ? ` (${data.local.reviews_count.toLocaleString("en-IN")})` : ""}`,
            data.local.km && `${data.local.km} km`,
            "not on the apps",
          ]
            .filter(Boolean)
            .join(" · ")}
          price="Call"
          phone={data.local.phone}
        />
      )}
      <motion.li
        variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
        className="px-3 py-1.5 text-[10px] font-semibold text-muted-foreground"
      >
        Zomato, pickup and local prices found with Scrapingdog
      </motion.li>
    </motion.ul>
  );
}

function breakdown(o: CompareOption) {
  const parts = [`${formatINR(o.item_price ?? 0)} + ${formatINR(o.fees ?? 0)} fees`];
  if (o.coupon && o.coupon_off) parts.push(`− ${formatINR(o.coupon_off)} ${o.coupon}`);
  return parts.join(" ");
}

function Row({
  label,
  sub,
  price,
  priceNote,
  lowest,
  href,
  phone,
}: {
  label: React.ReactNode;
  sub: string;
  price: string;
  priceNote?: string;
  lowest?: boolean;
  href?: string;
  phone?: string | null;
}) {
  const action = href ?? (phone ? `tel:${phone.replace(/\s/g, "")}` : undefined);
  return (
    <motion.li
      variants={{ hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } }}
      className={cn("flex items-center gap-2 px-3 py-2", lowest && "bg-brand-500/8")}
    >
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex items-center gap-1.5 font-semibold">
          {label}
          {lowest && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-500 px-1.5 py-px text-[10px] font-extrabold uppercase tracking-wide text-white">
              <Star className="size-2.5" aria-hidden /> lowest
            </span>
          )}
        </span>
        <span className="block truncate text-xs text-muted-foreground" title={sub}>
          {sub}
        </span>
      </span>
      {action ? (
        <a
          href={action}
          target={href ? "_blank" : undefined}
          rel="noreferrer"
          className={cn(focusRing, "inline-flex shrink-0 items-center gap-1 rounded font-extrabold tabular-nums hover:underline")}
        >
          {phone && !href && <Phone className="size-3" aria-hidden />}
          {price}
          {priceNote && <span className="text-[10px] font-semibold text-muted-foreground">{priceNote}</span>}
          {href && <ExternalLink className="size-3" aria-hidden />}
        </a>
      ) : (
        <span className="shrink-0 font-extrabold tabular-nums">
          {price} {priceNote && <span className="text-[10px] font-semibold text-muted-foreground">{priceNote}</span>}
        </span>
      )}
    </motion.li>
  );
}
