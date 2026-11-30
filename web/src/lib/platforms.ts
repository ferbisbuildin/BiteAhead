import type { Kind } from "./api";

/** Lanes in the order they're shown while loading, with each app's own colour for its dot. */
export const PLATFORMS: Record<Kind, string[]> = {
  food: ["Swiggy", "Zomato", "Direct pickup", "Famous in town"],
  grocery: ["Instamart", "Blinkit", "Zepto", "Flipkart", "Amazon", "BigBasket"],
};

export const PLATFORM_COLOR: Record<string, string> = {
  Swiggy: "#FF5200",
  Zomato: "#E23744",
  "Direct pickup": "#1BA672",
  "Famous in town": "#7C3AED",
  Instamart: "#E5267A",
  Blinkit: "#F8CB46",
  Zepto: "#5A1E8C",
  Flipkart: "#2874F0",
  Amazon: "#FF9900",
  BigBasket: "#84C225",
};

/** Where each lane's data comes from, said plainly under its name. */
export const PLATFORM_SOURCE: Record<string, string> = {
  Swiggy: "Your Swiggy cart, real bill",
  Zomato: "Restaurant menu + Zomato fees",
  "Direct pickup": "Restaurant price + parcel rider",
  "Famous in town": "Best rated on Google Maps, near or far",
  Instamart: "Live store prices near you",
  Blinkit: "Live store prices near you",
  Zepto: "Listed price on Google",
  Flipkart: "Flipkart search",
  Amazon: "Amazon.in search",
  BigBasket: "Listed price on Google",
};

/** What the user connects: one Swiggy sign-in covers Food and Instamart. `key` is what /api/me reports. */
export const CONNECTIONS = [
  { vertical: "swiggy", key: "food", label: "Swiggy", covers: "Food and Instamart" },
  { vertical: "zomato", key: "zomato", label: "Zomato", covers: "Food" },
] as const;

export const EXAMPLES: Record<Kind, string[]> = {
  food: ["paneer butter masala", "veg biryani", "masala dosa", "chole bhature"],
  grocery: ["amul butter 100g", "aashirvaad atta 5kg", "maggi noodles", "amul taaza milk 1l"],
};
