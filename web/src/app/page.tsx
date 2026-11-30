"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig } from "framer-motion";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { api, ApiError, type Budget, type Coupon, type Kind, type Profile, type Row } from "@/lib/api";
import { PLATFORMS } from "@/lib/platforms";
import { AppHeader } from "@/components/app/AppHeader";
import { Welcome } from "@/components/app/Welcome";
import { SearchHero, type Query } from "@/components/compare/SearchHero";
import { BestPick, OrderSheet, PlatformSection, SearchProgress, type Lane } from "@/components/compare/Results";
import { AccountsCard, BudgetCard, CouponsCard, RecentComparisons, TasteCard } from "@/components/compare/Home";
import { EXAMPLES } from "@/lib/platforms";

type Me = { name: string | null; connected: Record<string, boolean>; budget?: Budget };

function lastPlace(): { area: string; city: string } {
  try {
    return { area: "", city: "Jaipur", ...JSON.parse(localStorage.getItem("ba_place") || "{}") };
  } catch {
    return { area: "", city: "Jaipur" };
  }
}

export default function Home() {
  // undefined = still asking the server, null = no session yet
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [kind, setKind] = useState<Kind>("food");
  const [query, setQuery] = useState<Query | null>(null);
  const [lanes, setLanes] = useState<Lane[]>([]);
  const [coupons, setCoupons] = useState<Record<string, Coupon[]> | undefined>(undefined);
  const [running, setRunning] = useState(false);
  const [ordering, setOrdering] = useState<Row | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const pos = useRef({ lat: "26.8549", lng: "75.8243" });  // Jaipur until the browser shares a location

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        pos.current = { lat: String(p.coords.latitude), lng: String(p.coords.longitude) };
        localStorage.setItem("ba_pos", JSON.stringify(pos.current));
      },
      () => {},
      { timeout: 5000 }
    );
    api.me().then(
      (r) => setMe({ name: localStorage.getItem("ba_name"), connected: r.connected, budget: r.budget }),
      (e) => setMe(e instanceof ApiError && e.status === 401 ? null : { name: null, connected: {} })
    );
    return () => stop.current?.();
  }, []);

  const refreshMe = useCallback(() => {
    api.me().then((r) => setMe((m) => (m ? { ...m, connected: r.connected, budget: r.budget } : m)), () => {});
  }, []);

  const start = useCallback(async (name: string, profile: Profile) => {
    try {
      await api.login(name);
      await api.saveProfile(profile);
      localStorage.setItem("ba_name", name);
      const r = await api.me();
      setMe({ name, connected: r.connected, budget: r.budget });
    } catch {
      toast.error("Couldn't reach BiteAhead. Is the server running?");
    }
  }, []);

  const search = useCallback((q: Query) => {
    stop.current?.();
    setKind(q.kind);
    setQuery(q);
    setCoupons(undefined);
    setRunning(true);
    setLanes(PLATFORMS[q.kind].map((platform) => ({ platform, rows: [], done: false })));
    window.scrollTo({ top: 0, behavior: "smooth" });
    stop.current = api.compare(
      { q: q.q, kind: q.kind, area: q.area, city: q.city, ...pos.current },
      (e) => {
        if (e.type === "lane") {
          setLanes((ls) => {
            const lane = { platform: e.platform, rows: e.rows, error: e.error, done: true };
            return ls.some((l) => l.platform === e.platform) ? ls.map((l) => (l.platform === e.platform ? lane : l)) : [...ls, lane];
          });
        } else if (e.type === "coupons") {
          setCoupons((c) => ({ ...(c ?? {}), [e.platform]: e.coupons }));
        } else {
          setRunning(false);
        }
      },
      () => {
        setRunning(false);
        setLanes((ls) => ls.map((l) => (l.done ? l : { ...l, done: true, error: { error: "Lost connection to the server" } })));
      }
    );
  }, []);
  const quick = useCallback((k: Kind, q: string) => search({ kind: k, q, ...lastPlace() }), [search]);

  // Cheapest priced, in-stock option across every app that has answered.
  const priced = useMemo(
    () => lanes.flatMap((l) => l.rows).filter((r) => r.total != null && r.in_stock !== false).sort((a, b) => a.total! - b.total!),
    [lanes]
  );
  const best = priced[0] ?? null;
  // "less than X" compares like with like: the dearest app's cheapest option, not its biggest pack
  const worst = useMemo(() => {
    const lows = lanes.map((l) => l.rows.filter((r) => r.total != null && r.in_stock !== false).sort((a, b) => a.total! - b.total!)[0]).filter(Boolean);
    return lows.length > 1 ? lows.reduce((a, b) => (b.total! > a.total! ? b : a)) : null;
  }, [lanes]);
  const answered = lanes.filter((l) => l.done && l.rows.some((r) => r.total != null)).length;
  // apps with prices first, cheapest first; still-loading apps keep their place at the end
  const ordered = useMemo(() => {
    const low = (l: Lane) => Math.min(...l.rows.map((r) => r.total ?? Infinity));
    return [...lanes].sort((a, b) => Number(!a.done) - Number(!b.done) || low(a) - low(b));
  }, [lanes]);

  if (me === undefined) {
    return (
      <div role="status" className="flex min-h-dvh items-center justify-center bg-background text-muted-foreground">
        <Loader2 className="size-6 animate-spin" strokeWidth={2.4} aria-hidden /> <span className="sr-only">Loading</span>
      </div>
    );
  }
  if (me === null) return <MotionConfig reducedMotion="user"><Welcome onStart={start} /></MotionConfig>;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col bg-background">
        <AppHeader name={me.name} connected={me.connected} />
        <div className="mx-auto grid w-full max-w-[1400px] gap-6 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8 lg:px-8">
          <main className="flex min-w-0 flex-col gap-8">
            <SearchHero busy={running} onSearch={search} current={query} kind={kind} onKind={setKind} />
            {!query ? (
              <section className="flex flex-col gap-4">
                <h2 className="font-heading text-2xl font-extrabold tracking-[-0.02em]">Your recent comparisons</h2>
                <RecentComparisons onPick={quick} examples={EXAMPLES.food} />
              </section>
            ) : (
              <>
                {running && <SearchProgress lanes={lanes} />}
                <BestPick best={best} worst={worst} query={query.q} running={running} onOrder={setOrdering}
                  budgetLeft={me.budget?.left} appsAnswered={answered} />
                {ordered.map((l, i) => <PlatformSection key={l.platform} index={i} lane={l} bestRow={best} onOrder={setOrdering} />)}
              </>
            )}
          </main>
          <aside className="flex flex-col gap-5 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pb-4">
            <BudgetCard budget={me.budget} />
            <TasteCard onSearch={quick} />
            <AccountsCard connected={me.connected} />
            {kind === "food" && <CouponsCard key={query?.q ?? "home"} coupons={query ? coupons : undefined} />}
          </aside>
        </div>
        <OrderSheet row={ordering} onClose={() => { setOrdering(null); refreshMe(); }} />
      </div>
    </MotionConfig>
  );
}
