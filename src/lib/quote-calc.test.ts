import { describe, expect, it } from "vitest";
import { areaSqm, invoiceBalance, lineTotal, quoteLineFromMeasurement, quoteTotals } from "./quote-calc";

describe("quotation calculations", () => {
  it("prices per m² lines by width × drop × fullness × price × quantity", () => {
    // 2.4 m × 2.6 m × 2.2 fullness × $48 = $658.94
    expect(
      lineTotal({ pricing_method: "sqm", width_mm: 2400, drop_mm: 2600, fullness: 2.2, quantity: 1, unit_price: 48 }),
    ).toBe(658.94);
  });

  it("prices per-unit lines by price × quantity, ignoring size", () => {
    expect(
      lineTotal({ pricing_method: "unit", width_mm: 3000, drop_mm: 2000, fullness: 2, quantity: 3, unit_price: 85 }),
    ).toBe(255);
  });

  it("applies the discount before adding GST", () => {
    expect(quoteTotals(1000, 10, 10)).toEqual({ subtotal: 1000, discount: 100, tax: 90, total: 990 });
  });

  it("never shows a negative invoice balance", () => {
    expect(invoiceBalance(500, 650)).toBe(0);
    expect(invoiceBalance(500, 200)).toBe(300);
  });

  it("calculates sqm line total with custom dimensions and multiplier", () => {
    // 1.5 m × 2.0 m × 1.5 fullness × $30 × 2 qty = $270.00
    expect(
      lineTotal({ pricing_method: "sqm", width_mm: 1500, drop_mm: 2000, fullness: 1.5, quantity: 2, unit_price: 30 }),
    ).toBe(270);
  });

  it("calculates totals with 0% discount and standard tax", () => {
    expect(quoteTotals(2000, 0, 10)).toEqual({ subtotal: 2000, discount: 0, tax: 200, total: 2200 });
  });

  it("calculates window area in square meters accurately", () => {
    expect(areaSqm(2400, 2600)).toBe(6.24);
    expect(areaSqm(1800, 2400)).toBe(4.32);
    expect(areaSqm(1000, 1000)).toBe(1.0);
  });

  it("converts a measurement into a draft quote line", () => {
    const line = quoteLineFromMeasurement({
      room: "Lounge",
      window_name: "Sliding Door",
      width_mm: 3200,
      drop_mm: 2700,
    });
    expect(line.room).toBe("Lounge");
    expect(line.description).toBe("Lounge - Sliding Door");
    expect(line.pricing_method).toBe("sqm");
    expect(line.width_mm).toBe(3200);
    expect(line.drop_mm).toBe(2700);
    expect(line.fullness).toBe(2.0);
    expect(line.quantity).toBe(1);
  });
});
