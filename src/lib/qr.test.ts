import { describe, expect, it } from "vitest";
import { buildUpiUri, extractUpiId } from "./qr";

describe("UPI payment QR details", () => {
  it("extracts only an explicitly labelled UPI ID from payment settings", () => {
    expect(extractUpiId("Bank transfer details\nUPI ID: shop@okaxis")).toBe("shop@okaxis");
    expect(extractUpiId("Contact: hello@example.com")).toBeNull();
    expect(extractUpiId(null)).toBeNull();
  });

  it("builds an invoice-specific payment URI with the exact outstanding amount", () => {
    const uri = buildUpiUri({
      upiId: "shop@okaxis",
      payeeName: "CurtainFlow",
      amount: 1250,
      invoiceNumber: "INV-1001",
    });

    expect(uri).not.toBeNull();
    if (!uri) throw new Error("Expected an invoice payment URI");
    const params = new URL(uri).searchParams;
    expect(params.get("pa")).toBe("shop@okaxis");
    expect(params.get("pn")).toBe("CurtainFlow");
    expect(params.get("am")).toBe("1250.00");
    expect(params.get("tn")).toBe("Invoice INV-1001");
    expect(params.get("cu")).toBe("INR");
  });

  it("does not create a payment URI without a valid UPI ID", () => {
    expect(buildUpiUri({ amount: 100 })).toBeNull();
    expect(buildUpiUri({ upiId: "hello@example.com" })).toBeNull();
  });
});
