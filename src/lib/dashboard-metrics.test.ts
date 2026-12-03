import { describe, expect, it } from "vitest";
import { calculateExecutiveMetrics } from "./dashboard-metrics";

describe("executive dashboard metrics", () => {
  it("nets refunds and groups revenue into the latest six calendar months", () => {
    const result = calculateExecutiveMetrics({
      today: "2026-03-15",
      invoices: [],
      payments: [
        { amount: 100, paid_on: "2026-03-02", kind: "payment" },
        { amount: 25, paid_on: "2026-03-05", kind: "refund" },
        { amount: 50, paid_on: "2026-02-20", kind: "payment" },
        { amount: 200, paid_on: "2026-09-01", kind: "payment" },
      ],
      orders: [],
    });

    expect(result.currentMonthRevenue).toBe(75);
    expect(result.lastMonthRevenue).toBe(50);
    expect(result.revenueChart).toHaveLength(6);
    expect(result.revenueChart.map(({ key }) => key)).toEqual([
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
    expect(result.revenueChart[4]?.revenue).toBe(50);
    expect(result.revenueChart[5]?.revenue).toBe(75);
  });

  it("calculates open and overdue balances and counts active order statuses", () => {
    const result = calculateExecutiveMetrics({
      today: "2026-03-15",
      invoices: [
        { total: 100, amount_paid: 25, status: "partial", due_date: "2026-03-10" },
        { total: 200, amount_paid: 0, status: "unpaid", due_date: "2026-03-20" },
        { total: 500, amount_paid: 500, status: "paid", due_date: "2026-03-01" },
      ],
      payments: [],
      orders: [
        { status: "confirmed" },
        { status: "in_production" },
        { status: "ready_for_install" },
        { status: "ready_to_install" },
        { status: "completed" },
      ],
    });

    expect(result.totalOutstanding).toBe(275);
    expect(result.totalOverdue).toBe(75);
    expect(result.activeOrders).toBe(3);
  });
});
