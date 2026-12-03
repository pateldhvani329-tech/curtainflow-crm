import { isValidPhoneNumber } from "./phone";

export type FunnelStep = { key: string; question: string; options: string[] };
export type FunnelCategory = { id: string; label: string; steps: FunnelStep[] };

const STYLE: FunnelStep = {
  key: "style",
  question: "What style preference suits you most?",
  options: ["Contemporary", "Traditional", "Modern", "Colourful"],
};
const WINDOWS: FunnelStep = {
  key: "windows",
  question: "How many windows are you covering?",
  options: ["1–2", "3–4", "5+"],
};

/** Guided online quote request, mirroring the A1 Blinds & Curtains sales funnel. */
export const FUNNEL: FunnelCategory[] = [
  {
    id: "blinds",
    label: "Blinds",
    steps: [
      { key: "type", question: "Which blind type are you interested in?", options: ["Wood Venetians", "Perfect Fit", "Vertical", "Rollers"] },
      STYLE,
      { key: "room", question: "Which room are your blinds for?", options: ["Bedroom", "Bathroom", "Kitchen", "Living Room", "Children's Room"] },
      WINDOWS,
    ],
  },
  {
    id: "shutters",
    label: "Shutters",
    steps: [
      { key: "type", question: "Which shutter type are you interested in?", options: ["Bay Windows", "Cafe Style", "Conservatory", "Full Height", "Other"] },
      STYLE,
      { key: "material", question: "Do you have a material preference?", options: ["MDF", "Wood", "PVC", "No preference"] },
      WINDOWS,
    ],
  },
  {
    id: "curtains",
    label: "Curtains",
    steps: [
      { key: "type", question: "Which curtain type are you interested in?", options: ["Pinch Pleat", "Pencil Pleat", "Eyelets"] },
      STYLE,
      { key: "lining", question: "Do you have a curtain lining preference?", options: ["Standard", "Blackout", "Thermal"] },
      WINDOWS,
    ],
  },
  {
    id: "awnings",
    label: "Awnings",
    steps: [
      { key: "use", question: "Is the awning for a business or your home?", options: ["Commercial", "Residential"] },
      STYLE,
      { key: "mechanism", question: "Which awning mechanism are you interested in?", options: ["Manual", "Motorised"] },
      { key: "fabric", question: "Do you have a fabric preference?", options: ["Canvas", "Vinyl Laminated Polyester", "Vinyl Coated Polyester", "Other"] },
    ],
  },
];

/** One-line summary saved as the enquiry's product interest, e.g. "Blinds · Rollers · Modern · Kitchen · 3–4 windows". */
export function summarizeAnswers(category: FunnelCategory, answers: Record<string, string>) {
  const parts = [category.label];
  for (const step of category.steps) {
    const a = answers[step.key];
    if (a) parts.push(step.key === "windows" ? `${a} windows` : a);
  }
  return parts.join(" · ");
}

export function buildCustomerQuoteUrl(origin: string, token: string) {
  const parsedOrigin = new URL(origin);
  const hostname = parsedOrigin.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isLocalHost =
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname === "0.0.0.0" ||
    hostname.startsWith("127.") ||
    !hostname.includes(".") ||
    hostname.includes(":");
  const isIpAddress = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
  if (isLocalHost || isIpAddress) return null;

  const url = new URL(`/q/${encodeURIComponent(token)}`, origin);
  url.protocol = "https:";
  return url.toString();
}

export function buildCustomerQuoteShareData(quoteNumber: string, url: string) {
  const title = `Quotation ${quoteNumber}`;
  return {
    title,
    text: `${title}\nReview and approve your quotation:\n${url}`,
    url,
  };
}

export function buildWhatsAppApprovalUrl(phone: string, message: string) {
  const digits = phone.replace(/\D/g, "");
  if (!isValidPhoneNumber(digits)) return null;

  const url = new URL(`https://wa.me/${digits}`);
  url.searchParams.set("text", message);
  return url.toString();
}

export type ContactInput = { name: string; email: string; phone: string; consent: boolean };

/** Same rules the database enforces: a name, an email or phone, a valid email if given, and privacy consent. */
export function validateContact(c: ContactInput): string | null {
  if (c.name.trim().length < 2) return "Please enter your name";
  const email = c.email.trim();
  if (!email && !c.phone.trim()) return "Please enter an email or phone number";
  if (c.phone.trim() && !/^\d{10}$/.test(c.phone.trim())) {
    return "Please enter a valid 10-digit phone number";
  }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Please enter a valid email";
  if (!c.consent) return "Please accept the privacy policy";
  return null;
}
