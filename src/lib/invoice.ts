import { daysFromToday, money } from "@/lib/format";

export function invoiceState(r: { status: string; due_date: string | null }) {
  if (r.status === "paid") return "paid";
  const d = daysFromToday(r.due_date);
  if (d !== null && d < 0) return "overdue";
  return r.status;
}

export function buildInvoiceWhatsApp(args: {
  customerName: string;
  invoiceNumber: string;
  total: number;
  balance: number;
  dueDate: string;
  bankDetails?: string | null;
}): string {
  const text = `Hi ${args.customerName}, your tax invoice ${args.invoiceNumber} for ${money(args.total)} is ready (Balance owing: ${money(args.balance)}, Due: ${args.dueDate}).${
    args.bankDetails ? `\n\nBank Details for EFT:\n${args.bankDetails}` : ""
  }\n\nThank you for choosing A One Curtains and Blinds!`;
  
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
