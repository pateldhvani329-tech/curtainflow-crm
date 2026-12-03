import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type Option = { value: string; label: string };
export type Tone = "success" | "warning" | "info" | "danger" | "violet" | "neutral" | "primary";

export const ALL_ROLES: AppRole[] = [
  "admin",
  "manager",
  "sales",
  "measurer",
  "production",
  "installer",
  "accounts",
];

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  manager: "Manager",
  sales: "Sales",
  measurer: "Measurer",
  production: "Production",
  installer: "Installer",
  accounts: "Accounts",
};

/** Mirrors the database access rules: who may create and edit each module. */
export const WRITE_ROLES = {
  customers: ["admin", "manager", "sales"],
  enquiries: ["admin", "manager", "sales"],
  measurements: ["admin", "manager", "sales", "measurer"],
  suppliers: ["admin", "manager", "production"],
  products: ["admin", "manager", "production"],
  quotations: ["admin", "manager", "sales"],
  orders: ["admin", "manager", "sales", "production", "installer"],
  production_jobs: ["admin", "manager", "production"],
  installations: ["admin", "manager", "sales", "installer"],
  invoices: ["admin", "manager", "accounts"],
  payments: ["admin", "manager", "accounts"],
  tasks: ["admin", "manager", "sales", "measurer", "production", "installer", "accounts"],
  purchase_orders: ["admin", "manager", "production", "accounts"],
  stock: ["admin", "manager", "production"],
  customer_addresses: ["admin", "manager", "sales"],
  documents: ["admin", "manager", "sales", "measurer", "production", "installer", "accounts"],
} satisfies Record<string, AppRole[]>;

export const DELETE_ROLES: AppRole[] = ["admin", "manager"];

export const toOptions = (values: string[]): Option[] =>
  values.map((v) => ({ value: v, label: humanize(v) }));

export function humanize(value: string | null | undefined) {
  if (!value) return "—";
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const CUSTOMER_TYPES = toOptions(["residential", "commercial"]);
export const AU_STATES = toOptions(["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"]).map(
  (o) => ({ ...o, label: o.value }),
);
export const ENQUIRY_SOURCES = toOptions([
  "website",
  "referral",
  "phone",
  "showroom",
  "facebook",
  "instagram",
  "google",
]);
export const ENQUIRY_STATUSES = toOptions([
  "new",
  "contacted",
  "measure_booked",
  "quoted",
  "won",
  "lost",
]);
export const PRIORITIES = toOptions(["low", "medium", "high"]);
export const MEASUREMENT_STATUSES = toOptions(["scheduled", "completed", "cancelled"]);
export const MOUNT_TYPES = toOptions(["inside", "outside"]);
export const CONTROL_SIDES = toOptions(["left", "right", "centre"]);
export const PRODUCT_CATEGORIES = toOptions(["fabric", "blind", "track", "accessory", "service"]);
export const PRICING_METHODS: Option[] = [
  { value: "sqm", label: "Per m²" },
  { value: "unit", label: "Per unit" },
];
export const QUOTE_STATUSES = toOptions(["draft", "sent", "accepted", "declined", "expired"]);
export const ORDER_STATUSES = toOptions([
  "confirmed",
  "in_production",
  "ready_for_install",
  "installed",
  "completed",
  "cancelled",
]);
export const ORDER_FLOW = ["confirmed", "in_production", "ready_for_install", "installed", "completed"];
export const PRODUCTION_STAGES = toOptions([
  "fabric_ordered",
  "cutting",
  "sewing",
  "finishing",
  "quality_check",
  "ready",
]);
export const INSTALL_STATUSES = toOptions([
  "scheduled",
  "in_progress",
  "completed",
  "rescheduled",
  "cancelled",
]);
export const TIME_SLOTS = toOptions(["morning", "afternoon", "full_day"]);
export const INVOICE_STATUSES = toOptions(["unpaid", "partial", "paid"]);
export const PAYMENT_KINDS = toOptions(["payment", "refund"]);
export const TASK_STATUSES = toOptions(["todo", "in_progress", "done"]);
export const PO_STATUSES = toOptions(["draft", "ordered", "partially_received", "received", "cancelled"]);
export const STOCK_MOVEMENT_TYPES: Option[] = [
  { value: "in", label: "Stock in" },
  { value: "out", label: "Stock out" },
  { value: "adjust", label: "Adjustment (+/-)" },
];
export const NOTE_KINDS = toOptions(["note", "call", "email", "sms", "whatsapp", "meeting"]);
export const ADDRESS_LABELS = toOptions(["home", "site", "billing", "office", "investment_property"]);
export const PAYMENT_METHODS: Option[] = [
  { value: "bank_transfer", label: "Bank Transfer / NEFT" },
  { value: "upi", label: "UPI / QR Code" },
  { value: "card", label: "Card (Credit/Debit)" },
  { value: "cash", label: "Cash" },
  { value: "cheque", label: "Cheque" },
];

const TONES: Record<string, Tone> = {
  new: "info",
  contacted: "violet",
  measure_booked: "warning",
  quoted: "primary",
  won: "success",
  lost: "danger",
  low: "neutral",
  medium: "warning",
  high: "danger",
  scheduled: "info",
  completed: "success",
  cancelled: "danger",
  draft: "neutral",
  sent: "info",
  accepted: "success",
  declined: "danger",
  expired: "warning",
  confirmed: "info",
  in_production: "violet",
  ready_for_install: "warning",
  installed: "primary",
  fabric_ordered: "neutral",
  cutting: "info",
  sewing: "violet",
  finishing: "primary",
  quality_check: "warning",
  ready: "success",
  in_progress: "violet",
  rescheduled: "warning",
  unpaid: "danger",
  partial: "warning",
  paid: "success",
  residential: "primary",
  commercial: "violet",
  overdue: "danger",
  todo: "info",
  done: "success",
  ordered: "info",
  partially_received: "warning",
  received: "success",
  refund: "danger",
  payment: "success",
};

export const toneFor = (value: string | null | undefined): Tone =>
  (value && TONES[value]) || "neutral";
