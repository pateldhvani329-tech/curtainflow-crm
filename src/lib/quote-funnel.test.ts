import { describe, expect, it } from "vitest";
import {
  buildCustomerQuoteShareData,
  buildCustomerQuoteUrl,
  buildWhatsAppApprovalUrl,
  FUNNEL,
  summarizeAnswers,
  validateContact,
} from "./quote-funnel";

const ok = { name: "Priya Shah", email: "priya@example.com", phone: "", consent: true };

describe("online quote request", () => {
  it("offers blinds, shutters, curtains and awnings", () => {
    expect(FUNNEL.map((c) => c.label)).toEqual(["Blinds", "Shutters", "Curtains", "Awnings"]);
  });

  it("summarises the chosen answers for the enquiry", () => {
    const blinds = FUNNEL[0]!;
    expect(
      summarizeAnswers(blinds, {
        type: "Rollers",
        style: "Modern",
        room: "Kitchen",
        windows: "3–4",
      }),
    ).toBe("Blinds · Rollers · Modern · Kitchen · 3–4 windows");
  });

  it("requires privacy consent", () => {
    expect(validateContact({ ...ok, consent: false })).toBe("Please accept the privacy policy");
  });

  it("requires an email or a phone number", () => {
    expect(validateContact({ ...ok, email: "", phone: "" })).toBe(
      "Please enter an email or phone number",
    );
    expect(validateContact({ ...ok, email: "", phone: "0400123456" })).toBeNull();
    expect(validateContact({ ...ok, phone: "0400 123 456" })).toBe(
      "Please enter a valid 10-digit phone number",
    );
  });

  it("builds an HTTPS public quotation link on a deployed domain", () => {
    expect(buildCustomerQuoteUrl("http://visionblinds.example", "quote-token")).toBe(
      "https://visionblinds.example/q/quote-token",
    );
    expect(buildCustomerQuoteUrl("http://localhost:3000", "quote-token")).toBeNull();
    expect(buildCustomerQuoteUrl("http://127.0.0.1:3000", "quote-token")).toBeNull();
    expect(buildCustomerQuoteUrl("http://192.168.1.10:3000", "quote-token")).toBeNull();
    expect(buildCustomerQuoteUrl("http://crm", "quote-token")).toBeNull();
  });

  it("shares the quotation title and complete public URL in the message", () => {
    const url = "https://visionblinds.example/q/quote-token";
    const shareData = buildCustomerQuoteShareData("QT-3026", url);

    expect(shareData.title).toBe("Quotation QT-3026");
    expect(shareData.text).toContain(shareData.title);
    expect(shareData.text).toContain(url);
    expect(shareData.url).toBe(url);
  });

  it("builds an HTTPS WhatsApp link containing the customer's quotation URL", () => {
    const url = buildWhatsAppApprovalUrl(
      "0400 123 456",
      "Review quote: https://example.com/q/quote-token",
    );
    if (!url) throw new Error("Expected a WhatsApp approval URL");
    const shareUrl = new URL(url);
    expect(shareUrl.protocol).toBe("https:");
    expect(shareUrl.hostname).toBe("wa.me");
    expect(shareUrl.pathname).toBe("/0400123456");
    expect(shareUrl.searchParams.get("text")).toBe(
      "Review quote: https://example.com/q/quote-token",
    );
    expect(buildWhatsAppApprovalUrl("12345", "Review quote")).toBeNull();
    expect(buildWhatsAppApprovalUrl("04001234567", "Review quote")).toBeNull();
  });

  it("rejects an invalid email", () => {
    expect(validateContact({ ...ok, email: "not-an-email" })).toBe("Please enter a valid email");
  });

  it("summarises curtains category answers with lining and pleat", () => {
    const curtains = FUNNEL.find((c) => c.id === "curtains")!;
    expect(
      summarizeAnswers(curtains, {
        type: "Pinch Pleat",
        style: "Contemporary",
        lining: "Blackout",
        windows: "5+",
      }),
    ).toBe("Curtains · Pinch Pleat · Contemporary · Blackout · 5+ windows");
  });

  it("rejects names shorter than 2 characters", () => {
    expect(validateContact({ ...ok, name: "A" })).toBe("Please enter your name");
    expect(validateContact({ ...ok, name: "   " })).toBe("Please enter your name");
  });
});
