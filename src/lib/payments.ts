import { money } from "@/lib/format";

export type PaymentKind = "payment" | "refund";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Largest amount allowed: payments up to the balance owing, refunds up to what has been paid (net). */
export function paymentLimit(kind: PaymentKind, total: number, paid: number) {
  return kind === "refund" ? Math.max(0, round2(paid)) : Math.max(0, round2(total - paid));
}

export function validatePaymentAmount(kind: PaymentKind, amount: number, total: number, paid: number): string | null {
  if (!(amount > 0)) return "Amount must be more than ₹0.00";
  const limit = paymentLimit(kind, total, paid);
  if (amount > limit + 0.001)
    return kind === "refund"
      ? `A refund can't be more than the amount paid (${money(limit)})`
      : `Amount is more than the balance owing (${money(limit)})`;
  return null;
}

/** Signed amount for display/totals: refunds count as negative. */
export const signedAmount = (p: { amount: number | string; kind?: string | null }) =>
  p.kind === "refund" ? -Number(p.amount) : Number(p.amount);
