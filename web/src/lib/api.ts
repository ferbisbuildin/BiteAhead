/** Talks to the FastAPI backend. Same origin when served by it; NEXT_PUBLIC_API for `next dev`. */
export const API = process.env.NEXT_PUBLIC_API ?? "";

export type Kind = "food" | "grocery";

export interface Row {
  platform: string;
  item: string;
  total: number | null;
  estimate: boolean;
  item_price?: number;
  mrp?: number | null;
  qty?: string | null;
  in_stock?: boolean | null;
  image?: string | null;
  rating?: number | string | null;
  reviews_count?: number;
  restaurant?: string;
  via?: string;
  km?: number;
  phone?: string;
  address?: string;
  link?: string;
  note?: string;
  reviews?: { rating: number; text: string; when: string }[];
  usual?: boolean;
  fees?: number;
  before?: number;
  coupon?: string;
  coupon_off?: number;
  price_range?: string;
  open_state?: string;
  order?: Record<string, string> | null;
}

export interface LaneError { error: string; reconnect?: boolean }
export interface Coupon { code: string; offer: string }

export type StreamEvent =
  | { type: "lane"; platform: string; rows: Row[]; error?: LaneError }
  | { type: "coupons"; platform: string; coupons: Coupon[] }
  | { type: "done" };

export interface Profile { diet: "any" | "veg"; budget: number | null }
export interface Budget { budget: number | null; spent: number; left: number | null; days_left: number }
export interface Me { connected: Record<string, boolean>; profile: Profile; budget: Budget }
export interface Recent { q: string; kind: Kind; platform: string; total: number; when: number; image: string | null; worst: number | null }
export interface Idea { title: string; why: string; items: string[] }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(API + path, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j.detail || `Server answered ${r.status}`);
  return j as T;
}

export const api = {
  me: () => call<Me>("/api/me"),
  saveProfile: (p: Profile) => call<Profile>("/api/profile", { method: "POST", body: JSON.stringify(p) }),
  forYou: () => call<{ searches: { kind: Kind; q: string }[]; idea: Idea | null }>("/api/foryou"),
  opened: (r: Row) =>
    call("/api/event", { method: "POST", body: JSON.stringify({ kind: "open", platform: r.platform, item: r.item, restaurant: r.restaurant ?? "" }) }).catch(() => {}),
  recent: () => call<{ recent: Recent[] }>("/api/recent"),
  coupons: () => call<Record<string, Coupon[]>>("/api/coupons"),
  login: (name: string) => call<{ name: string }>("/api/login", { method: "POST", body: JSON.stringify({ name }) }),
  /** `o` carries the row's item, restaurant and amount too, so a placed order counts toward the budget. */
  order: (o: Record<string, string | number>, confirm = false) =>
    call<{ cart?: unknown; placed?: { message?: string } }>("/api/order", {
      method: "POST",
      body: JSON.stringify({ o, confirm }),
    }),
  connectUrl: (vertical: string) => `${API}/connect/${vertical}`,
  /** Opens the comparison stream; returns a function that stops it. */
  compare(params: Record<string, string>, onEvent: (e: StreamEvent) => void, onError: () => void) {
    const es = new EventSource(`${API}/api/compare?${new URLSearchParams(params)}`, { withCredentials: true });
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as StreamEvent;
      onEvent(e);
      if (e.type === "done") es.close();
    };
    es.onerror = () => { es.close(); onError(); };
    return () => es.close();
  },
};

export function formatINR(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}
