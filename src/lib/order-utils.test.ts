import { describe, it, expect } from "vitest";
import { isOrderOverdue, daysOverdue, nextOrderStatus, previousOrderStatus, orderWhatsAppMessage } from "./order-utils";

describe("order-utils", () => {
  it("determines if an order is overdue correctly", () => {
    expect(isOrderOverdue("2026-01-01", "confirmed", "2026-01-10")).toBe(true);
    expect(isOrderOverdue("2026-01-15", "confirmed", "2026-01-10")).toBe(false);
    expect(isOrderOverdue("2026-01-01", "completed", "2026-01-10")).toBe(false);
    expect(isOrderOverdue("2026-01-01", "cancelled", "2026-01-10")).toBe(false);
    expect(isOrderOverdue(null, "confirmed")).toBe(false);
  });

  it("calculates overdue days count accurately", () => {
    expect(daysOverdue("2026-01-05", "confirmed", "2026-01-10")).toBe(5);
    expect(daysOverdue("2026-01-15", "confirmed", "2026-01-10")).toBe(0);
    expect(daysOverdue("2026-01-05", "completed", "2026-01-10")).toBe(0);
  });

  it("advances status through ORDER_FLOW correctly", () => {
    expect(nextOrderStatus("confirmed")).toBe("in_production");
    expect(nextOrderStatus("in_production")).toBe("ready_for_install");
    expect(nextOrderStatus("ready_for_install")).toBe("installed");
    expect(nextOrderStatus("installed")).toBe("completed");
    expect(nextOrderStatus("completed")).toBeNull();
    expect(nextOrderStatus("cancelled")).toBeNull();

    expect(previousOrderStatus("completed")).toBe("installed");
    expect(previousOrderStatus("confirmed")).toBeNull();
  });

  it("formats customer WhatsApp message with order details", () => {
    const msg = orderWhatsAppMessage({
      customerName: "Rahul Sharma",
      orderNumber: "ORD-1001",
      status: "in_production",
      expectedDate: "2026-02-15",
      total: 1500,
    });
    expect(msg).toContain("Rahul Sharma");
    expect(msg).toContain("ORD-1001");
    expect(msg).toContain("In Production");
    expect(msg).toContain("Expected completion date:");
  });
});
