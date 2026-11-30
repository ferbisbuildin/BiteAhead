"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, MapPin, Search, Soup, ShoppingBasket } from "lucide-react";

import { cn } from "@/lib/utils";
import { focusRing } from "@/lib/design";
import type { Kind } from "@/lib/api";
import { EXAMPLES } from "@/lib/platforms";
import { Button } from "@/components/ui/button";

export interface Query { kind: Kind; q: string; area: string; city: string }

export function SearchHero({ busy, onSearch, current }: { busy: boolean; onSearch: (q: Query) => void; current: Query | null }) {
  const [kind, setKind] = useState<Kind>("food");
  const [q, setQ] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("Jaipur");
  // the placeholder cycles through examples, showing what kind of thing to type
  const [hint, setHint] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setHint((h) => h + 1), 2600);
    return () => clearInterval(t);
  }, []);
  const examples = EXAMPLES[kind];
  // a search started elsewhere (a "For you" chip) shows up in the box too
  useEffect(() => {
    if (!current) return;
    queueMicrotask(() => { setKind(current.kind); setQ(current.q); });
  }, [current]);

  const submit = (text = q) => {
    if (!text.trim() || busy) return;
    setQ(text);
    onSearch({ kind, q: text.trim(), area: area.trim(), city: city.trim() || "Jaipur" });
    localStorage.setItem("ba_place", JSON.stringify({ area: area.trim(), city: city.trim() || "Jaipur" }));
  };

  return (
    <section className="relative overflow-hidden border-b border-border bg-surface">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-glow opacity-70" />
      <div className="relative mx-auto flex max-w-5xl flex-col gap-5 px-5 py-10 lg:px-8 lg:py-14">
        <div className="flex w-fit gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="What are you looking for">
          {(["food", "grocery"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold transition",
                focusRing,
                kind === k ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {k === "food" ? <Soup className="size-4" aria-hidden /> : <ShoppingBasket className="size-4" aria-hidden />}
              {k === "food" ? "Food" : "Groceries"}
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.h1
            key={kind}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl font-heading text-4xl font-extrabold tracking-[-0.02em] text-foreground md:text-5xl"
          >
            {kind === "food" ? "What are you craving?" : "What do you need from the store?"}
          </motion.h1>
        </AnimatePresence>

        <motion.form
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          onSubmit={(e) => { e.preventDefault(); submit(); }}
          className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-2 shadow-layered md:flex-row md:items-center"
        >
          <label className="relative flex min-w-0 flex-[2] items-center gap-2 px-3">
            <Search className="size-5 shrink-0 text-brand-500" strokeWidth={2.4} aria-hidden />
            <span className="sr-only">Dish or item</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-describedby="search-hint"
              className="peer h-12 w-full min-w-0 bg-transparent text-lg font-semibold text-foreground outline-none"
            />
            {!q && (
              <span id="search-hint" aria-hidden className="pointer-events-none absolute left-10 overflow-hidden text-lg font-semibold text-muted-foreground/60">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={examples[hint % examples.length]}
                    className="block"
                    initial={{ y: "100%", opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: "-100%", opacity: 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {examples[hint % examples.length]}
                  </motion.span>
                </AnimatePresence>
              </span>
            )}
          </label>
          <label className={cn("flex min-w-0 flex-1 items-center gap-2 border-border px-3 md:border-l", kind === "grocery" && "md:flex-[0.8]")}>
            <MapPin className="size-4 shrink-0 text-muted-foreground" strokeWidth={2.4} aria-hidden />
            <span className="sr-only">Area</span>
            <input
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="Area, e.g. Malviya Nagar"
              className="h-12 w-full min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/70"
            />
            <span className="sr-only">City</span>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-12 w-20 min-w-0 bg-transparent text-sm font-semibold text-foreground outline-none"
              aria-label="City"
            />
          </label>
          <Button type="submit" size="lg" disabled={busy || !q.trim()} className="h-12 px-6 text-base">
            {busy ? <Loader2 className="size-4 animate-spin" strokeWidth={2.4} /> : "Find cheapest"}
          </Button>
        </motion.form>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Try</span>
          {EXAMPLES[kind].map((x, i) => (
            <motion.button
              key={`${kind}-${x}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 + i * 0.05, duration: 0.35 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => submit(x)}
              className={cn("rounded-full border border-border bg-card px-3 py-1 font-semibold text-foreground transition hover:border-brand-300", focusRing)}
            >
              {x}
            </motion.button>
          ))}
        </div>
      </div>
    </section>
  );
}
