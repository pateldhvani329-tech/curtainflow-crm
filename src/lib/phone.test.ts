import { describe, expect, it } from "vitest";
import { isValidPhoneNumber, sanitizePhoneNumber } from "./phone";

describe("phone number validation", () => {
  it("keeps up to ten digits and validates the exact length", () => {
    expect(sanitizePhoneNumber("+61 0400 123 456")).toBe("6104001234");
    expect(isValidPhoneNumber("0400123456")).toBe(true);
    expect(isValidPhoneNumber("040012345")).toBe(false);
    expect(isValidPhoneNumber("04001234567")).toBe(false);
  });
});
