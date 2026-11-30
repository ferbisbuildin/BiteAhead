"use client";

import { useEffect, useState } from "react";
import { History, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import { focusRing } from "@/lib/design";
import { api, type Idea, type Kind } from "@/lib/api";

/** Home before a search: repeat what you usually look for, plus one idea built from your habits. */
export function ForYou({ onSearch }: { onSearch: (kind: Kind, q: string) => void }) {
  const [data, setData] = useState<{ searches: { kind: Kind; q: string }[]; idea: Idea | null } | null>(null);
  useEffect(() => { api.forYou().then(setData, () => {}); }, []);
  if (!data || (!data.searches.length && !data.idea)) return null;

  return (
    <section className="mx-auto grid w-full max-w-5xl gap-4 px-5 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:px-8">
      {data.searches.length > 0 && (
        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-soft">
          <h2 className="flex items-center gap-2 font-heading text-lg font-extrabold"><History className="size-5 text-brand-500" aria-hidden /> You usually look for</h2>
          <p className="mt-1 text-sm text-muted-foreground">Learned from your searches and orders. Tap to check today&apos;s prices.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {data.searches.map((s) => (
              <button key={`${s.kind}-${s.q}`} type="button" onClick={() => onSearch(s.kind, s.q)}
                className={cn("rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-sm font-semibold capitalize transition hover:border-brand-300", focusRing)}>
                {s.q}
              </button>
            ))}
          </div>
        </div>
      )}
      {data.idea && (
        <div className="rounded-2xl border border-brand-500/25 bg-brand-500/5 p-5 shadow-soft">
          <h2 className="flex items-center gap-2 font-heading text-lg font-extrabold"><Sparkles className="size-5 text-brand-500" aria-hidden /> {data.idea.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{data.idea.why} Just an idea: ignore it if it&apos;s not for today.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {data.idea.items.map((i) => (
              <button key={i} type="button" onClick={() => onSearch("grocery", i)}
                className={cn("rounded-full bg-brand-500 px-3 py-1.5 text-sm font-bold text-white transition hover:bg-brand-600", focusRing)}>
                Compare {i}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
