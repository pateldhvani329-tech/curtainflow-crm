import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { getActiveCurrency, SUPPORTED_CURRENCIES, type CurrencyCode } from "./currency";

export function money(value: number | string | null | undefined, currency?: string | null) {
  const code = (currency && currency in SUPPORTED_CURRENCIES ? currency : getActiveCurrency()) as CurrencyCode;
  const info = SUPPORTED_CURRENCIES[code] || SUPPORTED_CURRENCIES.INR;
  const num = Number(value ?? 0);
  try {
    return new Intl.NumberFormat(info.locale, {
      style: "currency",
      currency: info.code,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${info.symbol} ${num.toFixed(2)}`;
  }
}

/** Crisp PDF-safe money format that works across all PDF readers without font glyph issues */
export function pdfMoney(value: number | string | null | undefined, currency?: string | null) {
  const code = (currency && currency in SUPPORTED_CURRENCIES ? currency : getActiveCurrency()) as CurrencyCode;
  const info = SUPPORTED_CURRENCIES[code] || SUPPORTED_CURRENCIES.INR;
  const num = Number(value ?? 0);
  return `${info.pdfPrefix}${num.toLocaleString(info.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function compactMoney(value: number, currency?: string | null) {
  const code = (currency && currency in SUPPORTED_CURRENCIES ? currency : getActiveCurrency()) as CurrencyCode;
  const info = SUPPORTED_CURRENCIES[code] || SUPPORTED_CURRENCIES.INR;
  const abs = Math.abs(value);
  if (code === "INR") {
    if (abs >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
    if (abs >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `₹${(value / 1000).toFixed(1)}k`;
    return `₹${Math.round(value)}`;
  }
  if (abs >= 1000000) return `${info.symbol}${(value / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${info.symbol}${(value / 1000).toFixed(1)}k`;
  return `${info.symbol}${Math.round(value)}`;
}

export function fmtDate(value: string | null | undefined, pattern = "d MMM yyyy") {
  if (!value) return "—";
  try {
    return format(parseISO(value), pattern);
  } catch {
    return value;
  }
}

export function todayISO() {
  return format(new Date(), "yyyy-MM-dd");
}

export function addDaysISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return format(d, "yyyy-MM-dd");
}

export function daysFromToday(value: string | null | undefined) {
  if (!value) return null;
  return differenceInCalendarDays(parseISO(value), new Date());
}

export function initials(name: string | null | undefined) {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}
