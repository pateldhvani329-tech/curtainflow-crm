import { supabase } from "@/integrations/supabase/client";
import { addDaysISO, todayISO } from "@/lib/format";
import { lineTotal, quoteTotals } from "@/lib/quote-calc";

/** The existing quotation status rules, shared by conversion UI and tests. */
export function canConvertQuote(status: string, validUntil: string, today: string) {
  return status === "accepted" || (!["declined", "expired"].includes(status) && validUntil >= today);
}

export function orderEditPayload(payload: Record<string, unknown>) {
  return {
    expected_date: typeof payload["expected_date"] === "string" && payload["expected_date"] ? payload["expected_date"] : null,
    notes: typeof payload["notes"] === "string" && payload["notes"].trim() ? payload["notes"].trim() : null,
  };
}

/**
 * Ensures an order exists for a given quotation ID.
 * If no order exists yet, creates one automatically from the quotation & its items.
 */
export async function createOrderForAcceptedQuote(quoteId: string): Promise<{ orderId: string | null; created: boolean; error?: string }> {
  const { data: existing, error: existingError } = await supabase
    .from("orders")
    .select("id")
    .eq("quotation_id", quoteId)
    .maybeSingle();

  if (existingError) {
    return { orderId: null, created: false, error: existingError.message };
  }

  if (existing?.id) {
    return { orderId: existing.id, created: false };
  }

  const { data: q, error: qErr } = await supabase
    .from("quotations")
    .select("*, quotation_items(*)")
    .eq("id", quoteId)
    .single();

  if (qErr || !q) {
    return { orderId: null, created: false, error: qErr?.message ?? "Quotation not found" };
  }

  // Compute accurate totals in case DB triggers did not run
  const items = q.quotation_items ?? [];
  const itemsSub = items.reduce((sum, it) => {
    const lt = Number(it.line_total);
    if (lt > 0) return sum + lt;
    return (
      sum +
      lineTotal({
        pricing_method: it.pricing_method,
        width_mm: Number(it.width_mm) || 0,
        drop_mm: Number(it.drop_mm) || 0,
        fullness: Number(it.fullness) || 1,
        quantity: Number(it.quantity) || 0,
        unit_price: Number(it.unit_price) || 0,
      })
    );
  }, 0);

  const calc = quoteTotals(itemsSub, Number(q.discount_percent ?? 0), Number(q.tax_percent ?? 0));
  const netSubtotal = Number(q.subtotal) > 0 ? Number(q.subtotal) - Number(q.discount_amount) : calc.subtotal - calc.discount;
  const taxAmount = Number(q.subtotal) > 0 ? Number(q.tax_amount) : calc.tax;
  const total = Number(q.total) > 0 ? Number(q.total) : calc.total;

  const { data: orderRow, error: insErr } = await supabase
    .from("orders")
    .insert({
      customer_id: q.customer_id,
      quotation_id: q.id,
      status: "confirmed",
      order_date: todayISO(),
      expected_date: addDaysISO(21),
      subtotal: Math.max(0, netSubtotal),
      tax_amount: Math.max(0, taxAmount),
      total: Math.max(0, total),
      notes: q.notes,
    })
    .select("id")
    .single();

  if (insErr?.code === "23505") {
    const { data: concurrentOrder, error: lookupError } = await supabase
      .from("orders")
      .select("id")
      .eq("quotation_id", q.id)
      .maybeSingle();

    if (lookupError) {
      return { orderId: null, created: false, error: lookupError.message };
    }
    if (concurrentOrder?.id) {
      return { orderId: concurrentOrder.id, created: false };
    }
  }

  if (insErr || !orderRow) {
    return { orderId: null, created: false, error: insErr?.message ?? "Could not create order" };
  }

  if (q.status !== "accepted") {
    await supabase.from("quotations").update({ status: "accepted" }).eq("id", q.id);
  }
  if (q.enquiry_id) {
    await supabase.from("enquiries").update({ status: "won" }).eq("id", q.enquiry_id);
  }

  return { orderId: orderRow.id, created: true };
}

/**
 * Checks for any accepted quotations that do not have an order yet and creates orders for them.
 */
export async function syncAcceptedQuotesToOrders(): Promise<number> {
  const { data: acceptedQuotes, error } = await supabase
    .from("quotations")
    .select("id, orders(id)")
    .eq("status", "accepted");

  if (error || !acceptedQuotes?.length) return 0;

  const missing = acceptedQuotes.filter((q) => !q.orders || q.orders.length === 0);
  if (!missing.length) return 0;

  let createdCount = 0;
  for (const q of missing) {
    const res = await createOrderForAcceptedQuote(q.id);
    if (res.created) createdCount += 1;
  }
  return createdCount;
}
