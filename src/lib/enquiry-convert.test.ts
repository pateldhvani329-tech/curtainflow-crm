import { describe, expect, it } from "vitest";
import { CONVERTED_ENQUIRY_STATUS, measurementFromEnquiry, quoteFromEnquiry } from "./enquiry-convert";

const enquiry = { id: "enq-1", customer_id: "cust-1", product_interest: "Curtains · Pinch Pleat" };

describe("convert enquiry to quote", () => {
  it("links the new draft quote to the same customer and enquiry", () => {
    const q = quoteFromEnquiry(enquiry, "2026-11-23", 30);
    expect(q.customer_id).toBe("cust-1");
    expect(q.enquiry_id).toBe("enq-1");
    expect(q.status).toBe("draft");
  });

  it("is valid for the company's quote validity days", () => {
    expect(quoteFromEnquiry(enquiry, "2026-11-23", 14).valid_until).toBe("2026-12-07");
  });

  it("falls back to 30 days when no validity is set", () => {
    expect(quoteFromEnquiry(enquiry, "2026-11-23", 0).valid_until).toBe("2026-12-23");
  });

  it("carries the product interest into the quote notes", () => {
    expect(quoteFromEnquiry(enquiry, "2026-11-23", 30).notes).toBe("Quote for: Curtains · Pinch Pleat");
    expect(quoteFromEnquiry({ ...enquiry, product_interest: null }, "2026-11-23", 30).notes).toBeNull();
  });

  it("moves the enquiry to quoted", () => {
    expect(CONVERTED_ENQUIRY_STATUS).toBe("quoted");
  });

  it("ignores whitespace-only product interest and sets notes to null", () => {
    expect(quoteFromEnquiry({ ...enquiry, product_interest: "    " }, "2026-11-23", 30).notes).toBeNull();
  });

  it("calculates 60-day custom validity date correctly", () => {
    expect(quoteFromEnquiry(enquiry, "2026-11-23", 60).valid_until).toBe("2027-01-22");
  });

  it("creates a valid measurement booking from an enquiry", () => {
    const m = measurementFromEnquiry(enquiry, "2026-11-25");
    expect(m.customer_id).toBe("cust-1");
    expect(m.enquiry_id).toBe("enq-1");
    expect(m.room).toBe("Curtains · Pinch Pleat");
    expect(m.scheduled_date).toBe("2026-11-25");
    expect(m.status).toBe("scheduled");
    expect(m.notes).toContain("Curtains · Pinch Pleat");
  });

  it("defaults room to Main Room if no product interest", () => {
    const m = measurementFromEnquiry({ ...enquiry, product_interest: null }, "2026-11-25");
    expect(m.room).toBe("Main Room");
    expect(m.notes).toBeNull();
  });
});
