import QRCode from "qrcode";

export type UpiQrParams = {
  upiId?: string | null | undefined;
  payeeName?: string | null | undefined;
  amount?: number | null | undefined;
  invoiceNumber?: string | null | undefined;
  notes?: string | null | undefined;
};

const UPI_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9.\-_]*@[a-zA-Z0-9]+$/;

/** Reads only an explicitly labeled UPI ID, never a business email or a fake fallback. */
export function extractUpiId(bankDetails: string | null | undefined): string | null {
  if (!bankDetails) return null;
  const match = bankDetails.match(
    /\bupi(?:\s*id)?\s*[:\-]\s*([a-zA-Z0-9][a-zA-Z0-9.\-_]*@[a-zA-Z0-9]+)\b/i,
  );
  return match?.[1] && UPI_ID_PATTERN.test(match[1]) ? match[1] : null;
}

/** Generates standard NPCI UPI payment URL */
export function buildUpiUri(params: UpiQrParams): string | null {
  const pa = params.upiId?.trim();
  if (!pa || !UPI_ID_PATTERN.test(pa)) return null;

  const pn = encodeURIComponent((params.payeeName || "CurtainFlow Interiors").trim());
  const am = params.amount && params.amount > 0 ? Number(params.amount).toFixed(2) : "";
  const tn = encodeURIComponent(
    params.notes || (params.invoiceNumber ? `Invoice ${params.invoiceNumber}` : "Payment"),
  );

  let uri = `upi://pay?pa=${encodeURIComponent(pa)}&pn=${pn}`;
  if (am) uri += `&am=${am}`;
  uri += `&tn=${tn}&cu=INR`;
  return uri;
}

/** Generates a base64 PNG data URL of the UPI QR Code */
export async function generateUpiQrDataUrl(params: UpiQrParams, size = 200): Promise<string | null> {
  const uri = buildUpiUri(params);
  if (!uri) return null;

  return QRCode.toDataURL(uri, {
    width: size,
    margin: 1,
    color: {
      dark: "#18223a",
      light: "#ffffff",
    },
    errorCorrectionLevel: "M",
  });
}
