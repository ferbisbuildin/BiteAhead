"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { motion } from "framer-motion";
import { ArrowRight, Loader2 } from "lucide-react";

import { DUR, EASE, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { focusRing } from "@/lib/design";
import type { Profile } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LottiePlayer } from "@/components/ui/LottiePlayer";
import { LogoMark } from "./Logo";

gsap.registerPlugin(useGSAP);

export function Welcome({ onStart }: { onStart: (name: string, profile: Profile) => Promise<void> }) {
  const [name, setName] = useState("");
  const [diet, setDiet] = useState<Profile["diet"]>("any");
  const [budget, setBudget] = useState("");
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      gsap.from(".ob-step", { opacity: 0, y: 14, duration: DUR.base, stagger: 0.07, ease: EASE.soft });
    },
    { scope: rootRef }
  );

  const start = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    const b = parseInt(budget.replace(/[^0-9]/g, ""), 10);
    await onStart(name.trim(), { diet, budget: b > 0 ? b : null });
    setBusy(false);
  };

  return (
    <div ref={rootRef} className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background p-6">
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md rounded-lg border border-border bg-card p-8 shadow-soft"
      >
        <div className="mb-4 flex items-center justify-between">
          <span className="flex items-center gap-2 font-heading text-lg font-extrabold">
            <LogoMark className="size-9" /> BiteAhead
          </span>
        </div>
        <LottiePlayer path="/animations/delivery-bike.json" className="ob-step mx-auto h-36 w-full max-w-[260px]" />
        <h1 className="ob-step mt-2 font-heading text-3xl font-extrabold tracking-[-0.02em] text-foreground">
          Stop paying more for the same plate
        </h1>
        <p className="ob-step mt-2 text-sm leading-[1.4] text-muted-foreground">
          One search checks Swiggy, Zomato, the restaurant down the road with a parcel rider, and six grocery apps.
          You see what you would really pay on each, and order the cheapest.
        </p>
        <div className="ob-step mt-7 flex flex-col gap-4">
          <div>
            <label htmlFor="welcome-name" className="mb-1.5 block text-sm font-medium leading-[1.4] text-muted-foreground">
              Your name
            </label>
            <Input
              id="welcome-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your first name"
              autoComplete="given-name"
              onKeyDown={(e) => e.key === "Enter" && start()}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <fieldset>
              <legend className="mb-1.5 block text-sm font-medium leading-[1.4] text-muted-foreground">You eat</legend>
              <div className="flex gap-1 rounded-lg bg-muted p-1" role="radiogroup">
                {(["any", "veg"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={diet === d}
                    onClick={() => setDiet(d)}
                    className={cn("flex-1 rounded-md py-1.5 text-sm font-bold transition", focusRing,
                      diet === d ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground")}
                  >
                    {d === "veg" ? "Veg only" : "Everything"}
                  </button>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="welcome-budget" className="mb-1.5 block text-sm font-medium leading-[1.4] text-muted-foreground">
                Monthly budget <span className="font-normal">(optional)</span>
              </label>
              <Input id="welcome-budget" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="₹ 5,000" />
            </div>
          </div>
          <Button onClick={start} disabled={!name.trim() || busy} size="lg" className="mt-1 w-full">
            {busy ? <Loader2 className="size-4 animate-spin" strokeWidth={2.4} /> : <>Start comparing <ArrowRight className="size-4" strokeWidth={2.4} /></>}
          </Button>
          <p className="text-center text-xs leading-[1.4] text-muted-foreground">
            Nothing is ordered without your second tap, and orders are cash on delivery.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
