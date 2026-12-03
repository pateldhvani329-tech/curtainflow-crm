import { describe, expect, it } from "vitest";
import { paymentLimit, signedAmount, validatePaymentAmount } from "./payments";

describe("payments and refunds", () => {
  it("a payment cannot exceed the balance owing", () => {
    expect(paymentLimit("payment", 1000, 400)).toBe(600);
    expect(validatePaymentAmount("payment", 600.01, 1000, 400)).toMatch(/balance owing/);
    expect(validatePaymentAmount("payment", 600, 1000, 400)).toBeNull();
  });

  it("a refund cannot exceed the amount already paid", () => {
    expect(paymentLimit("refund", 1000, 400)).toBe(400);
    expect(validatePaymentAmount("refund", 400.5, 1000, 400)).toMatch(/amount paid/);
    expect(validatePaymentAmount("refund", 150, 1000, 400)).toBeNull();
  });

  it("zero or negative amounts are rejected", () => {
    expect(validatePaymentAmount("payment", 0, 1000, 0)).not.toBeNull();
    expect(validatePaymentAmount("refund", -5, 1000, 400)).not.toBeNull();
  });

  it("refunds count as negative money", () => {
    expect(signedAmount({ amount: 50, kind: "refund" })).toBe(-50);
    expect(signedAmount({ amount: "50", kind: "payment" })).toBe(50);
  });

  it("allows paying the exact balance owing", () => {
    expect(validatePaymentAmount("payment", 500, 1500, 1000)).toBeNull();
  });

  it("allows a full refund matching the exact amount paid", () => {
    expect(validatePaymentAmount("refund", 400, 1000, 400)).toBeNull();
  });
});
