import { useEffect, useState } from "react";

export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP" | "AUD" | "NZD" | "AED" | "CAD" | "SGD";

export type CurrencyInfo = {
  code: CurrencyCode;
  symbol: string;
  name: string;
  locale: string;
  pdfPrefix: string;
};

export const SUPPORTED_CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  INR: { code: "INR", symbol: "₹", name: "Indian Rupee (₹ INR)", locale: "en-IN", pdfPrefix: "Rs. " },
  USD: { code: "USD", symbol: "$", name: "US Dollar ($ USD)", locale: "en-US", pdfPrefix: "$ " },
  EUR: { code: "EUR", symbol: "€", name: "Euro (€ EUR)", locale: "de-DE", pdfPrefix: "EUR " },
  GBP: { code: "GBP", symbol: "£", name: "British Pound (£ GBP)", locale: "en-GB", pdfPrefix: "GBP " },
  AUD: { code: "AUD", symbol: "A$", name: "Australian Dollar (A$ AUD)", locale: "en-AU", pdfPrefix: "A$ " },
  NZD: {
    code: "NZD",
    symbol: "NZ$",
    name: "New Zealand Dollar (NZ$ NZD)",
    locale: "en-NZ",
    pdfPrefix: "NZ$ ",
  },
  AED: { code: "AED", symbol: "AED", name: "UAE Dirham (AED)", locale: "en-AE", pdfPrefix: "AED " },
  CAD: { code: "CAD", symbol: "C$", name: "Canadian Dollar (C$ CAD)", locale: "en-CA", pdfPrefix: "C$ " },
  SGD: { code: "SGD", symbol: "S$", name: "Singapore Dollar (S$ SGD)", locale: "en-SG", pdfPrefix: "S$ " },
};

export const CURRENCY_OPTIONS = Object.values(SUPPORTED_CURRENCIES).map((c) => ({
  value: c.code,
  label: c.name,
}));

function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, value);
}

const INR_EXCHANGE_RATES: Record<CurrencyCode, number> = {
  INR: 1,
  USD: 0.0111,
  EUR: 0.0097,
  GBP: 0.0083,
  AUD: 0.0169,
  NZD: 0.0188,
  AED: 0.0408,
  CAD: 0.0151,
  SGD: 0.0149,
};

export function convertFromINR(value: number, currency: string | null | undefined) {
  const code = currency && isCurrencyCode(currency) ? currency : "INR";
  return value * INR_EXCHANGE_RATES[code];
}

const STORAGE_KEY = "curtainflow_active_currency";

export function getActiveCurrency(): CurrencyCode {
  if (typeof window === "undefined") return "INR";
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as CurrencyCode | null;
    if (saved && saved in SUPPORTED_CURRENCIES) {
      return saved;
    }
  } catch {
    /* ignore storage access error */
  }
  return "INR";
}

export function setActiveCurrency(code: CurrencyCode) {
  if (typeof window === "undefined") return;
  if (!(code in SUPPORTED_CURRENCIES)) return;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("currencychange", { detail: code }));
}

/** Hook to reactively read and update the selected currency */
export function useActiveCurrency(): [CurrencyCode, (c: CurrencyCode) => void] {
  const [currency, setCurrency] = useState<CurrencyCode>(() => getActiveCurrency());

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<CurrencyCode>).detail;
      setCurrency(detail || getActiveCurrency());
    };
    window.addEventListener("currencychange", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("currencychange", handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  return [currency, setActiveCurrency];
}
