import { useEffect, useState } from "react";
import { Check, Copy, Landmark, QrCode, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { money } from "@/lib/format";
import { buildUpiUri, extractUpiId, generateUpiQrDataUrl } from "@/lib/qr";
import {
  SUPPORTED_CURRENCIES,
  useActiveCurrency,
  type CurrencyCode,
} from "@/lib/currency";
import { Button } from "@/components/ui/button";

interface UpiQrCardProps {
  companyName?: string | null | undefined;
  bankDetails?: string | null | undefined;
  amount: number;
  invoiceNumber?: string | null | undefined;
  currency?: string | null | undefined;
}

function isCurrencyCode(value: string): value is CurrencyCode {
  return value in SUPPORTED_CURRENCIES;
}

export function UpiQrCard({
  companyName,
  bankDetails,
  amount,
  invoiceNumber,
  currency: invoiceCurrency,
}: UpiQrCardProps) {
  const [activeCurrency] = useActiveCurrency();
  const currency =
    invoiceCurrency && isCurrencyCode(invoiceCurrency)
      ? invoiceCurrency
      : activeCurrency;
  const [qrSrc, setQrSrc] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [qrError, setQrError] = useState(false);

  const currInfo = SUPPORTED_CURRENCIES[currency] || SUPPORTED_CURRENCIES.INR;
  const isINR = currency === "INR";
  const upiId = extractUpiId(bankDetails);
  const upiUri = isINR
    ? buildUpiUri({
        upiId,
        payeeName: companyName,
        amount,
        invoiceNumber,
      })
    : null;

  useEffect(() => {
    let active = true;
    setQrError(false);
    if (!isINR || !upiId) {
      setQrSrc(null);
      return () => {
        active = false;
      };
    }

    void generateUpiQrDataUrl(
      {
        upiId,
        payeeName: companyName,
        amount,
        invoiceNumber,
      },
      260,
    )
      .then((src) => {
        if (active) setQrSrc(src);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setQrError(true);
        toast.error(
          error instanceof Error ? error.message : "Could not generate the UPI QR code",
        );
      });
    return () => {
      active = false;
    };
  }, [isINR, upiId, companyName, amount, invoiceNumber]);

  const copyUpi = () => {
    if (!upiId) return;
    void navigator.clipboard.writeText(upiId);
    setCopied(true);
    toast.success("UPI ID copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  };

  const copyBank = () => {
    if (!bankDetails) return;
    void navigator.clipboard.writeText(bankDetails);
    setCopied(true);
    toast.success("Bank details copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="surface overflow-hidden rounded-xl border border-border p-5">
      <div className="flex items-center justify-between pb-3 border-b border-border">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {isINR && upiId ? <QrCode className="size-4" /> : <Landmark className="size-4" />}
          </div>
          <div>
            <h3 className="text-sm font-semibold">
              {isINR && upiId ? "Scan & Pay via UPI" : "Payment Details"}
            </h3>
            <p className="text-xs text-muted-foreground">
              {isINR && upiId ? "યુપીઆઈ સ્કેન કરી પેમેન્ટ કરો" : `Pay in ${currInfo.name}`}
            </p>
          </div>
        </div>
        {amount > 0 && <span className="text-xs font-bold text-primary tabular">{money(amount, currency)}</span>}
      </div>

      {isINR && upiId ? (
        <div className="mt-4 flex flex-col items-center text-center">
          {qrSrc ? (
            <div className="relative rounded-xl border border-border bg-white p-2 shadow-sm">
              <img src={qrSrc} alt="UPI QR Code" className="size-40 object-contain rounded-lg" />
            </div>
          ) : qrError ? (
            <p className="flex size-40 items-center justify-center rounded-xl bg-destructive/10 p-4 text-xs text-destructive">
              QR code could not be generated. Please try again.
            </p>
          ) : (
            <div className="flex size-40 items-center justify-center rounded-xl bg-muted animate-pulse">
              <QrCode className="size-8 text-muted-foreground" />
            </div>
          )}

          <div className="mt-3 flex items-center justify-center gap-1.5 flex-wrap">
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">GPay</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">PhonePe</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">Paytm</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">BHIM</span>
          </div>

          <div className="mt-3.5 flex w-full items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-xs">
            <div className="text-left overflow-hidden text-ellipsis">
              <span className="text-[10px] text-muted-foreground block uppercase font-medium">UPI ID</span>
              <span className="font-mono font-semibold text-foreground text-xs select-all truncate block">{upiId}</span>
            </div>
            <Button variant="ghost" size="icon" className="size-7 shrink-0 ml-1" onClick={copyUpi} title="Copy UPI ID">
              {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
            </Button>
          </div>

          <div className="mt-3 w-full space-y-2">
            {upiUri && (
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs gap-1.5 sm:hidden"
                onClick={() => {
                  window.location.href = upiUri;
                }}
              >
                <Smartphone className="size-3.5" /> Pay in UPI App
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3.5">
          {isINR && !upiId && (
            <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              Add a valid UPI ID in Settings under Bank / payment details to enable scan-to-pay.
            </p>
          )}
          <div className="rounded-lg bg-muted/60 p-3 text-xs space-y-2">
            <div className="flex items-center justify-between text-muted-foreground font-medium">
              <span>Bank Wire / Transfer</span>
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px] gap-1" onClick={copyBank}>
                <Copy className="size-3" /> Copy
              </Button>
            </div>
            <p className="whitespace-pre-wrap font-mono text-[11px] text-foreground leading-relaxed">
              {bankDetails || "Bank details available on invoice"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
