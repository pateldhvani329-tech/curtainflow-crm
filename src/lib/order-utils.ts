import { ORDER_FLOW } from "@/lib/constants";
import { humanize } from "@/lib/constants";
import { fmtDate, money } from "@/lib/format";

export function isOrderOverdue(expectedDate: string | null | undefined, status: string, todayStr?: string): boolean {
  if (!expectedDate) return false;
  if (status === "completed" || status === "cancelled") return false;
  const today = todayStr ?? new Date().toISOString().slice(0, 10);
  return expectedDate < today;
}

export function daysOverdue(expectedDate: string | null | undefined, status: string, todayStr?: string): number {
  if (!isOrderOverdue(expectedDate, status, todayStr) || !expectedDate) return 0;
  const today = new Date(todayStr ?? new Date().toISOString().slice(0, 10));
  const exp = new Date(expectedDate);
  const diffTime = today.getTime() - exp.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

export function nextOrderStatus(currentStatus: string): string | null {
  const idx = ORDER_FLOW.indexOf(currentStatus as (typeof ORDER_FLOW)[number]);
  if (idx === -1 || idx >= ORDER_FLOW.length - 1) return null;
  return ORDER_FLOW[idx + 1] ?? null;
}

export function previousOrderStatus(currentStatus: string): string | null {
  const idx = ORDER_FLOW.indexOf(currentStatus as (typeof ORDER_FLOW)[number]);
  if (idx <= 0) return null;
  return ORDER_FLOW[idx - 1] ?? null;
}

export function orderWhatsAppMessage(args: {
  customerName?: string | null;
  orderNumber: string;
  status: string;
  expectedDate?: string | null;
  total?: number;
}): string {
  const name = args.customerName ? ` ${args.customerName}` : "";
  const statusLabel = humanize(args.status);
  const expected = args.expectedDate ? ` Expected completion date: ${fmtDate(args.expectedDate)}.` : "";
  const total = args.total !== undefined ? ` (Total: ${money(args.total)})` : "";

  return `Hello${name}, here is an update on your CurtainFlow order ${args.orderNumber}${total}. Status: *${statusLabel}*.${expected} Thank you!`;
}
