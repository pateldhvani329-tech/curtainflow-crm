import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { convertFromINR, SUPPORTED_CURRENCIES, useActiveCurrency } from "./currency";

describe("dashboard currency conversion", () => {
  it("converts INR amounts using the selected currency without changing INR", () => {
    expect(convertFromINR(1000, "INR")).toBe(1000);
    expect(convertFromINR(1000, "USD")).toBe(11.1);
    expect(convertFromINR(1000, "NZD")).toBe(18.8);
    expect(SUPPORTED_CURRENCIES.NZD.code).toBe("NZD");
  });

  it("reacts immediately when the user changes the active currency", () => {
    const { result } = renderHook(() => useActiveCurrency());

    act(() => result.current[1]("AUD"));

    expect(result.current[0]).toBe("AUD");
  });

  it("falls back to INR for unsupported currencies", () => {
    expect(convertFromINR(1000, "JPY")).toBe(1000);
  });
});
