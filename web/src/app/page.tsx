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
import { BestPick, CouponStrip, OrderSheet, PlatformLane, SearchProgress, type Lane } from "@/components/compare/Results";
import { ForYou } from "@/components/compare/ForYou";

type Me = { name: string | null; connected: Record<string, boolean>; budget?: Budget };

/** The area and city of the last search, for searches started from a "For you" chip. */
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
  const [query, setQuery] = useState<Query | null>(null);
  const [lanes, setLanes] = useState<Lane[]>([]);
  const [coupons, setCoupons] = useState<Record<string, Coupon[]>>({});
  const [running, setRunning] = useState(false);
  const [ordering, setOrdering] = useState<Row | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const pos = useRef({ lat: "26.8549", lng: "75.8243" });  // Jaipur until the browser shares a location

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (p) => { pos.current = { lat: String(p.coords.latitude), lng: String(p.coords.longitude) }; },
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
    setQuery(q);
    setCoupons({});
    setRunning(true);
    setLanes(PLATFORMS[q.kind].map((platform) => ({ platform, rows: [], done: false })));
    stop.current = api.compare(
      { q: q.q, kind: q.kind, area: q.area, city: q.city, ...pos.current },
      (e) => {
        if (e.type === "lane") {
          setLanes((ls) => {
            const lane = { platform: e.platform, rows: e.rows, error: e.error, done: true };
            return ls.some((l) => l.platform === e.platform)
              ? ls.map((l) => (l.platform === e.platform ? lane : l))
              : [...ls, lane];
          });
        } else if (e.type === "coupons") {
          setCoupons((c) => ({ ...c, [e.platform]: e.coupons }));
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

  // Cheapest priced, in-stock option across every lane that has answered.
  const priced = useMemo(
    () => lanes.flatMap((l) => l.rows).filter((r) => r.total != null && r.in_stock !== false).sort((a, b) => a.total! - b.total!),
    [lanes]
  );
  const best = priced[0] ?? null;
  // "you save" compares like with like: the dearest app's cheapest option, not its biggest pack
  const worst = useMemo(() => {
    const lows = lanes.map((l) => l.rows.filter((r) => r.total != null && r.in_stock !== false).sort((a, b) => a.total! - b.total!)[0]).filter(Boolean);
    return lows.length > 1 ? lows.reduce((a, b) => (b.total! > a.total! ? b : a)) : null;
  }, [lanes]);
  // Answered lanes with prices first, cheapest first; still-loading lanes keep their place at the end.
  const ordered = useMemo(() => {
    const low = (l: Lane) => Math.min(...l.rows.map((r) => r.total ?? Infinity));
    return [...lanes].sort((a, b) => Number(!a.done) - Number(!b.done) || low(a) - low(b));
  }, [lanes]);

  if (me === undefined) {
    return (
      <div role="status" className="flex min-h-dvh items-center justify-center gap-2 bg-background text-sm text-muted-foreground">
        <Loader2 className="size-5 animate-spin" strokeWidth={2.4} aria-hidden /> <span className="sr-only">Loading</span>
      </div>
    );
  }
  if (me === null) return <MotionConfig reducedMotion="user"><Welcome onStart={start} /></MotionConfig>;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col bg-background">
        <AppHeader name={me.name} connected={me.connected} budget={me.budget} />
        <SearchHero busy={running} onSearch={search} current={query} />
        {!query && <ForYou onSearch={(kind: Kind, q: string) => search({ kind, q, ...lastPlace() })} />}
        {query && (
          <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-5 py-8 lg:px-8">
            {running && <SearchProgress lanes={lanes} />}
            <BestPick best={best} worst={worst} query={query.q} running={running} onOrder={setOrdering} budgetLeft={me.budget?.left} />
            <CouponStrip coupons={coupons} />
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {ordered.map((l, i) => <PlatformLane key={l.platform} index={i} lane={l} bestRow={best} onOrder={setOrdering} />)}
            </div>
          </main>
        )}
        <OrderSheet row={ordering} onClose={() => { setOrdering(null); refreshMe(); }} />
      </div>
    </MotionConfig>
  );
}
