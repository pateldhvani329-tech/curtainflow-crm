/**
 * Quotation maths. Mirrors the database triggers so the editor can preview
 * a line before it is saved; the database remains the source of truth.
 */
export type PricingMethod = "sqm" | "unit" | string;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function lineTotal(input: {
  pricing_method: PricingMethod;
  width_mm: number;
  drop_mm: number;
  fullness: number;
  quantity: number;
  unit_price: number;
}) {
  const { pricing_method, width_mm, drop_mm, fullness, quantity, unit_price } = input;
  if (pricing_method === "sqm") {
    return round2((width_mm / 1000) * (drop_mm / 1000) * fullness * unit_price * quantity);
  }
  return round2(unit_price * quantity);
}

export function areaSqm(width_mm: number, drop_mm: number) {
  return round2((width_mm / 1000) * (drop_mm / 1000));
}

/** Prepares a draft quotation line item directly from a window measurement. */
export function quoteLineFromMeasurement(m: {
  room: string;
  window_name?: string | null;
  width_mm: number;
  drop_mm: number;
  notes?: string | null;
}) {
  const label = m.window_name ? `${m.room} - ${m.window_name}` : m.room;
  return {
    description: label,
    room: m.room,
    pricing_method: "sqm",
    width_mm: m.width_mm,
    drop_mm: m.drop_mm,
    fullness: 2.0,
    quantity: 1,
    unit_price: 0,
    line_total: 0,
  };
}

export function quoteTotals(subtotal: number, discountPercent: number, taxPercent: number) {
  const s = round2(subtotal);
  const discount = round2((s * discountPercent) / 100);
  const tax = round2(((s - discount) * taxPercent) / 100);
  return { subtotal: s, discount, tax, total: round2(s - discount + tax) };
}

export function invoiceBalance(total: number, paid: number) {
  return round2(Math.max(0, total - paid));
}
