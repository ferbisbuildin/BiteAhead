"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, MapPin, Search, Soup, ShoppingBasket } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Kind } from "@/lib/api";
import { EXAMPLES } from "@/lib/platforms";

export interface Query { kind: Kind; q: string; area: string; city: string }

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Navy hero card: greeting, the question, and one white search pill. */
export function SearchHero({ busy, onSearch, current, kind, onKind }: {
  busy: boolean; onSearch: (q: Query) => void; current: Query | null; kind: Kind; onKind: (k: Kind) => void;
}) {
  const [q, setQ] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("Jaipur");
  const [hello, setHello] = useState("");
  const [hint, setHint] = useState(0);

  useEffect(() => {
    queueMicrotask(() => {
      setHello(greeting());
      try {
        const p = JSON.parse(localStorage.getItem("ba_place") || "{}");
        if (p.area) setArea(p.area);
        if (p.city) setCity(p.city);
      } catch { /* first visit */ }
    });
    const t = setInterval(() => setHint((h) => h + 1), 2600);  // cycles example dishes in the empty box
    return () => clearInterval(t);
  }, []);
  // a search started elsewhere (a tile, a taste chip) shows up in the box too
  useEffect(() => {
    if (current) queueMicrotask(() => setQ(current.q));
  }, [current]);

  const examples = EXAMPLES[kind];
  const submit = (text = q) => {
    if (!text.trim() || busy) return;
    const place = { area: area.trim(), city: city.trim() || "Jaipur" };
    localStorage.setItem("ba_place", JSON.stringify(place));
    onSearch({ kind, q: text.trim(), ...place });
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="relative isolate overflow-hidden rounded-2xl bg-[#0b1030] px-6 py-8 text-white shadow-layered md:px-10 md:py-10"
    >
      {/* the accent shapes: the one loud element, like a plate seen from above */}
      <motion.div
        aria-hidden
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
        className="absolute -right-24 -top-28 -z-10 size-[26rem] rounded-full bg-brand-500"
      />
      <motion.div
        aria-hidden
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.25 }}
        className="absolute -bottom-40 right-40 -z-10 size-72 rounded-full bg-brand-700/60"
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium text-white/75">
            {hello && <>{hello}, </>}<MapPin className="size-3.5" aria-hidden /> {city}
          </p>
          <AnimatePresence mode="wait">
            <motion.h1
              key={kind}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="mt-1 font-heading text-3xl font-extrabold tracking-[-0.02em] md:text-[2.6rem] md:leading-[1.1]"
            >
              {kind === "food" ? "What are you craving?" : "What do you need from the store?"}
            </motion.h1>
          </AnimatePresence>
        </div>
        <div className="flex gap-1 rounded-full bg-white/10 p-1 backdrop-blur" role="tablist" aria-label="What are you looking for">
          {(["food", "grocery"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => onKind(k)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                kind === k ? "bg-white text-[#0b1030]" : "text-white/80 hover:text-white"
              )}
            >
              {k === "food" ? <Soup className="size-4" aria-hidden /> : <ShoppingBasket className="size-4" aria-hidden />}
              {k === "food" ? "Food" : "Groceries"}
            </button>
          ))}
        </div>
      </div>

      <motion.form
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        className="mt-7 flex flex-col gap-1 rounded-[1.75rem] bg-white p-1.5 text-neutral-900 shadow-layered md:flex-row md:items-center md:rounded-full"
      >
        <label className="relative flex min-w-0 flex-[2] items-center gap-2.5 pl-4 pr-2">
          {busy ? <Loader2 className="size-5 shrink-0 animate-spin text-brand-500" aria-hidden /> : <Search className="size-5 shrink-0 text-brand-500" strokeWidth={2.4} aria-hidden />}
          <span className="sr-only">Dish or item</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-describedby="search-hint"
            className="h-12 w-full min-w-0 bg-transparent text-lg font-semibold outline-none"
          />
          {!q && (
            <span id="search-hint" aria-hidden className="pointer-events-none absolute left-12 overflow-hidden text-lg text-neutral-400">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={`${kind}-${hint % examples.length}`}
                  className="block"
                  initial={{ y: "100%", opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: "-100%", opacity: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                >
                  Try &ldquo;{examples[hint % examples.length]}&rdquo;
                </motion.span>
              </AnimatePresence>
            </span>
          )}
        </label>
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-neutral-200 px-4 md:rounded-none md:border-0 md:border-l">
          <MapPin className="size-4 shrink-0 text-neutral-400" strokeWidth={2.4} aria-hidden />
          <span className="sr-only">Area</span>
          <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Your area"
            className="h-11 w-full min-w-0 bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-neutral-500" />
          <input value={city} onChange={(e) => setCity(e.target.value)} aria-label="City"
            className="h-11 w-20 min-w-0 bg-transparent text-sm font-semibold outline-none" />
        </label>
        <motion.button
          whileTap={{ scale: 0.96 }}
          type="submit"
          disabled={busy || !q.trim()}
          className="h-12 shrink-0 rounded-full bg-brand-500 px-7 text-base font-extrabold text-white transition hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60"
        >
          {busy ? "Checking…" : "Find cheapest"}
        </motion.button>
      </motion.form>
    </motion.section>
  );
}
