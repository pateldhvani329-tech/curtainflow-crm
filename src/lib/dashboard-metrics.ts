import { format, parseISO, startOfMonth, subMonths } from "date-fns";
import { signedAmount } from "@/lib/payments";

type InvoiceMetricRow = {
  total: number | string;
  amount_paid: number | string;
  status: string;
  due_date: string | null;
};

type PaymentMetricRow = {
  amount: number | string;
  paid_on: string;
  kind: string | null;
};

type OrderMetricRow = {
  status: string;
};

type RevenueMonth = {
  key: string;
  month: string;
  revenue: number;
};

export type ExecutiveMetrics = {
  currentMonthRevenue: number;
  lastMonthRevenue: number;
  totalOutstanding: number;
  totalOverdue: number;
  activeOrders: number;
  revenueChart: RevenueMonth[];
};

const ACTIVE_ORDER_STATUSES = new Set(["confirmed", "in_production", "ready_for_install"]);

const roundCurrency = (value: number) => Math.round(value * 100) / 100;

export function calculateExecutiveMetrics(args: {
  today: string;
  invoices: InvoiceMetricRow[];
  payments: PaymentMetricRow[];
  orders: OrderMetricRow[];
}): ExecutiveMetrics {
  const currentMonth = args.today.slice(0, 7);
  const previousMonth = format(subMonths(startOfMonth(parseISO(args.today)), 1), "yyyy-MM");
  const chartStart = startOfMonth(subMonths(parseISO(args.today), 5));
  const revenueChart = Array.from({ length: 6 }, (_, index) => {
    const date = subMonths(startOfMonth(parseISO(args.today)), 5 - index);
    return {
      key: format(date, "yyyy-MM"),
      month: format(date, "MMM"),
      revenue: 0,
    };
  });

  let currentMonthRevenue = 0;
  let lastMonthRevenue = 0;
  for (const payment of args.payments) {
    if (payment.paid_on < format(chartStart, "yyyy-MM-dd") || payment.paid_on > args.today) {
      continue;
    }

    const amount = signedAmount(payment);
    const paymentMonth = payment.paid_on.slice(0, 7);
    if (paymentMonth === currentMonth) currentMonthRevenue += amount;
    if (paymentMonth === previousMonth) lastMonthRevenue += amount;

    const month = revenueChart.find((entry) => entry.key === paymentMonth);
    if (month) month.revenue += amount;
  }

  let totalOutstanding = 0;
  let totalOverdue = 0;
  for (const invoice of args.invoices) {
    if (invoice.status !== "unpaid" && invoice.status !== "partial") continue;
    const balance = Math.max(0, Number(invoice.total) - Number(invoice.amount_paid));
    totalOutstanding += balance;
    if (invoice.due_date && invoice.due_date < args.today) totalOverdue += balance;
  }

  return {
    currentMonthRevenue: roundCurrency(currentMonthRevenue),
    lastMonthRevenue: roundCurrency(lastMonthRevenue),
    totalOutstanding: roundCurrency(totalOutstanding),
    totalOverdue: roundCurrency(totalOverdue),
    activeOrders: args.orders.filter((order) => ACTIVE_ORDER_STATUSES.has(order.status)).length,
    revenueChart: revenueChart.map((month) => ({
      ...month,
      revenue: roundCurrency(month.revenue),
    })),
  };
}
