import { fmtDate, pdfMoney } from "@/lib/format";
import { humanize } from "@/lib/constants";
import { generateUpiQrDataUrl, extractUpiId } from "@/lib/qr";
import { getActiveCurrency, type CurrencyCode } from "@/lib/currency";

export type PdfLanguage = "en" | "gu";

type Company = {
  company_name: string;
  abn: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  bank_details: string | null;
  quote_terms: string | null;
  tax_label: string;
  currency?: string | null;
} | null;

type Customer = {
  full_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
} | null;

type Line = {
  description: string;
  room: string | null;
  pricing_method: string;
  width_mm: number;
  drop_mm: number;
  fullness: number;
  quantity: number;
  unit_price: number;
  line_total: number;
};

// Executive Letterhead Color Palette
const NAVY: [number, number, number] = [20, 31, 54]; // Deep corporate navy
const TEAL: [number, number, number] = [31, 162, 153]; // Modern accent teal
const GOLD: [number, number, number] = [212, 160, 23]; // Accent gold
const GREY: [number, number, number] = [100, 110, 128]; // Muted secondary text
const LIGHT_BG: [number, number, number] = [248, 250, 252]; // Soft background
const BORDER_COLOR: [number, number, number] = [226, 232, 240];

async function load() {
  const [{ jsPDF }, autoTable] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { jsPDF, autoTable: autoTable.default };
}

/** Renders high-resolution bilingual or Gujarati label image using offscreen canvas in browser */
function renderBilingualBadge(english: string, gujarati?: string): string | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    canvas.width = 460;
    canvas.height = gujarati ? 70 : 45;

    ctx.fillStyle = "transparent";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.font = 'bold 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Shruti", sans-serif';
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "right";
    ctx.fillText(english, canvas.width - 10, 26);

    if (gujarati) {
      ctx.font = 'normal 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Shruti", sans-serif';
      ctx.fillStyle = "#2dd4bf"; // Light teal
      ctx.fillText(gujarati, canvas.width - 10, 56);
    }

    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

/** Professional corporate letterhead header */
function letterheadHeader(
  doc: import("jspdf").jsPDF,
  company: Company,
  titleEn: string,
  titleGu: string,
  docNumber: string,
  lang: PdfLanguage = "en",
) {
  // Top deep navy letterhead banner
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 210, 36, "F");

  // Accent line
  doc.setFillColor(...TEAL);
  doc.rect(0, 36, 210, 2, "F");

  // Company Name
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(company?.company_name ?? "CurtainFlow Interiors", 14, 15);

  // Company Subtitle / Contacts
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(200, 215, 230);
  const contactParts = [company?.address, company?.phone, company?.email].filter(Boolean).join("  |  ");
  doc.text(contactParts, 14, 22);

  // GSTIN / Tax identifier
  const gstin = company?.abn ? `GSTIN / Reg: ${company.abn}` : null;
  const web = company?.website ? `Web: ${company.website}` : null;
  const extra = [gstin, web].filter(Boolean).join("  |  ");
  if (extra) doc.text(extra, 14, 28);

  // Document Title & Badge on Right
  const badgeImg = renderBilingualBadge(titleEn, lang === "gu" ? titleGu : undefined);
  if (badgeImg) {
    try {
      doc.addImage(badgeImg, "PNG", 130, 6, 68, lang === "gu" ? 18 : 12);
    } catch {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(18);
      doc.setTextColor(255, 255, 255);
      doc.text(titleEn, 196, 16, { align: "right" });
    }
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text(titleEn, 196, 16, { align: "right" });
  }

  // Document Number
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`# ${docNumber}`, 196, 30, { align: "right" });
}

/** Bill To customer information card */
function billToCard(
  doc: import("jspdf").jsPDF,
  customer: Customer,
  meta: [string, string][],
  lang: PdfLanguage = "en",
) {
  const cardY = 44;
  const cardHeight = 32;

  // Background card for customer details
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(14, cardY, 182, cardHeight, 2, 2, "F");
  doc.setDrawColor(...BORDER_COLOR);
  doc.roundedRect(14, cardY, 182, cardHeight, 2, 2, "S");

  // Section title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text(lang === "gu" ? "BILLED TO / ગ્રાહકની વિગત" : "BILLED TO / CUSTOMER DETAILS", 18, cardY + 6);

  // Customer Name
  doc.setTextColor(...NAVY);
  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.text(customer?.full_name ?? "—", 18, cardY + 12);

  // Address & Contacts
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...GREY);
  const addr = [customer?.address, [customer?.suburb, customer?.state, customer?.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  if (addr) doc.text(addr, 18, cardY + 18);
  const contact = [customer?.phone ? `Ph: ${customer.phone}` : null, customer?.email ? `Email: ${customer.email}` : null].filter(Boolean).join("  |  ");
  if (contact) doc.text(contact, 18, cardY + 24);

  // Metadata block on right side
  meta.forEach(([k, v], i) => {
    const my = cardY + 9 + i * 6.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...GREY);
    doc.text(k, 145, my, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...NAVY);
    doc.text(v, 190, my, { align: "right" });
  });
}

function lineRows(items: Line[], curr?: string | null) {
  return items.map((it) => [
    it.description + (it.room ? `\nRoom: ${it.room}` : ""),
    it.pricing_method === "sqm"
      ? `${it.width_mm} × ${it.drop_mm} mm (${((it.width_mm * it.drop_mm) / 1000000).toFixed(2)} m²)\n${it.fullness}× fullness`
      : "Standard unit",
    String(it.quantity),
    pdfMoney(it.unit_price, curr) + (it.pricing_method === "sqm" ? "/m²" : ""),
    pdfMoney(it.line_total, curr),
  ]);
}

function totalsBlock(doc: import("jspdf").jsPDF, y: number, rows: [string, string, boolean?][]) {
  const boxWidth = 90;
  const boxX = 106;
  const boxHeight = rows.length * 6.5 + 4;

  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(boxX, y - 2, boxWidth, boxHeight, 1.5, 1.5, "F");
  doc.setDrawColor(...BORDER_COLOR);
  doc.roundedRect(boxX, y - 2, boxWidth, boxHeight, 1.5, 1.5, "S");

  rows.forEach(([k, v, bold], i) => {
    const yy = y + 4 + i * 6.5;
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 10.5 : 8.5);
    doc.setTextColor(...(bold ? NAVY : GREY));
    doc.text(k, boxX + 6, yy);
    doc.setTextColor(...(bold ? ([16, 120, 110] as [number, number, number]) : NAVY));
    doc.text(v, boxX + boxWidth - 6, yy, { align: "right" });
  });

  return y + boxHeight + 6;
}

/** Embeds the UPI QR Code, Bank Details and Signature section */
async function paymentAndSignBlock(
  doc: import("jspdf").jsPDF,
  y: number,
  company: Company,
  amount: number,
  invoiceNumber: string,
  lang: PdfLanguage = "en",
  curr?: string | null,
) {
  // If running out of page height, add a clean second page
  if (y > 220) {
    doc.addPage();
    y = 20;
  }

  const blockY = y;
  const currencyCode = (curr || company?.currency || getActiveCurrency()) as CurrencyCode;
  const isINR = currencyCode === "INR";
  const upiId = extractUpiId(company?.bank_details);

  const qrDataUrl =
    isINR && upiId
      ? await generateUpiQrDataUrl({
          upiId,
          payeeName: company?.company_name || "CurtainFlow Interiors",
          amount: amount > 0 ? amount : undefined,
          invoiceNumber,
        })
      : null;

  // 1. Payment Box on Left
  const qrBoxWidth = 86;
  const qrBoxHeight = 36;
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(14, blockY, qrBoxWidth, qrBoxHeight, 2, 2, "F");
  doc.setDrawColor(...BORDER_COLOR);
  doc.roundedRect(14, blockY, qrBoxWidth, qrBoxHeight, 2, 2, "S");

  if (isINR && upiId && qrDataUrl) {
    doc.addImage(qrDataUrl, "PNG", 17, blockY + 3, 30, 30);
    // QR Info Text
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(lang === "gu" ? "SCAN & PAY VIA UPI" : "SCAN & PAY VIA UPI", 50, blockY + 9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...GREY);
    doc.text("GPay | PhonePe | Paytm | BHIM", 50, blockY + 14);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...TEAL);
    doc.text(`UPI ID: ${upiId}`, 50, blockY + 21);

    if (amount > 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(...GREY);
      doc.text(`Amount: ${pdfMoney(amount, currencyCode)}`, 50, blockY + 27);
    }
  } else {
    // International Wire / Bank Payment Info
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text("PAYMENT INSTRUCTIONS", 18, blockY + 9);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY);
    doc.text(`Currency: ${currencyCode}`, 18, blockY + 15);
    doc.text(`Amount Due: ${pdfMoney(amount, currencyCode)}`, 18, blockY + 21);
    doc.text(
      isINR
        ? upiId
          ? "UPI QR could not be generated"
          : "UPI ID not set in Settings"
        : "Accepted via International Wire / Bank Transfer",
      18,
      blockY + 27,
    );
  }

  // 2. Bank Details Box in Center/Right
  const bankBoxX = 105;
  const bankBoxWidth = 91;
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(bankBoxX, blockY, bankBoxWidth, qrBoxHeight, 2, 2, "F");
  doc.setDrawColor(...BORDER_COLOR);
  doc.roundedRect(bankBoxX, blockY, bankBoxWidth, qrBoxHeight, 2, 2, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text(lang === "gu" ? "BANK TRANSFER / બેંક વિગત" : "BANK TRANSFER DETAILS", bankBoxX + 6, blockY + 8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  const bankText = company?.bank_details || "Bank details available on invoice";
  const wrappedBank = doc.splitTextToSize(bankText, bankBoxWidth - 12);
  doc.text(wrappedBank, bankBoxX + 6, blockY + 14);

  // 3. Authorized Signature block below
  const signY = blockY + qrBoxHeight + 8;
  if (signY > 260) {
    doc.addPage();
  }

  doc.setDrawColor(...BORDER_COLOR);
  doc.line(135, signY + 14, 196, signY + 14);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text(
    lang === "gu"
      ? `For ${company?.company_name ?? "Company"} (અધિકૃત સહી)`
      : `For ${company?.company_name ?? "Company"} (Authorized Signatory)`,
    196,
    signY + 18,
    { align: "right" },
  );

  return signY + 22;
}

function footerText(doc: import("jspdf").jsPDF, y: number, title: string, text: string | null | undefined) {
  if (!text) return y;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text(title, 14, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  const wrapped = doc.splitTextToSize(text, 182);
  doc.text(wrapped, 14, y + 4.5);
  return y + 7 + wrapped.length * 3.8;
}

export async function quotationPdf(args: {
  company: Company;
  customer: Customer;
  quote: {
    quote_number: string;
    issue_date: string;
    valid_until: string;
    status: string;
    subtotal: number;
    discount_percent: number;
    discount_amount: number;
    tax_percent: number;
    tax_amount: number;
    total: number;
    notes: string | null;
  };
  approval?: { name: string; date: string; signature: string | null } | null;
  items: Line[];
  lang?: PdfLanguage;
  currency?: string | null;
}) {
  const { jsPDF, autoTable } = await load();
  const { company, customer, quote, items, lang = "en", currency } = args;
  const curr = currency || company?.currency || getActiveCurrency();
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  // 1. Corporate Letterhead Header
  letterheadHeader(doc, company, "QUOTATION", "અંદાજપત્ર", quote.quote_number, lang);

  // 2. Bill To & Metadata Card
  billToCard(
    doc,
    customer,
    [
      ["Date", fmtDate(quote.issue_date)],
      ["Valid Until", fmtDate(quote.valid_until)],
      ["Status", humanize(quote.status)],
    ],
    lang,
  );

  // 3. Line Items Table
  autoTable(doc, {
    startY: 80,
    head: [["Item Description", "Size / Specifications", "Qty", "Rate", "Total Amount"]],
    body: lineRows(items, curr),
    theme: "grid",
    headStyles: { fillColor: TEAL, textColor: 255, fontStyle: "bold", fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.5, textColor: NAVY, lineColor: BORDER_COLOR },
    columnStyles: { 2: { halign: "center" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" } },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let y = ((doc as any).lastAutoTable?.finalY ?? 120) + 6;
  const tax = company?.tax_label ?? "GST";

  // 4. Totals Summary Block
  y = totalsBlock(doc, y, [
    ["Subtotal", pdfMoney(quote.subtotal, curr)],
    ...(Number(quote.discount_amount) > 0
      ? ([[`Discount (${quote.discount_percent}%)`, `-${pdfMoney(quote.discount_amount, curr)}`]] as [string, string][])
      : []),
    [`${tax} (${quote.tax_percent}%)`, pdfMoney(quote.tax_amount, curr)],
    ["Total Amount", pdfMoney(quote.total, curr), true],
  ]);

  // 5. Notes & Terms
  y = footerText(doc, y, "Notes", quote.notes);
  y = footerText(doc, y, lang === "gu" ? "Terms & Conditions (નિયમો અને શરતો)" : "Terms & Conditions", company?.quote_terms);
  y = footerText(doc, y, lang === "gu" ? "Bank & Payment Details (બેંક વિગતો)" : "Payment Instructions", company?.bank_details);

  // 6. Signatory block
  if (y > 255) {
    doc.addPage();
    y = 20;
  }
  doc.setDrawColor(...BORDER_COLOR);
  doc.line(135, y + 14, 196, y + 14);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text(
    lang === "gu"
      ? `For ${company?.company_name ?? "Company"} (અધિકૃત સહી)`
      : `For ${company?.company_name ?? "Company"} (Authorized Signatory)`,
    196,
    y + 18,
    { align: "right" },
  );

  if (args.approval) {
    y += 24;
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text("Customer Approval", 14, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY);
    doc.text(`Approved by ${args.approval.name} on ${fmtDate(args.approval.date, "d MMM yyyy, h:mm a")}`, 14, y + 4.5);
    if (args.approval.signature) {
      try {
        doc.addImage(args.approval.signature, "PNG", 14, y + 7, 50, 16);
      } catch {
        /* ignore invalid signature */
      }
    }
  }

  doc.save(`${quote.quote_number}.pdf`);
}

export async function invoicePdf(args: {
  company: Company;
  customer: Customer;
  invoice: {
    invoice_number: string;
    issue_date: string;
    due_date: string;
    status: string;
    subtotal: number;
    tax_amount: number;
    total: number;
    amount_paid: number;
    notes: string | null;
  };
  orderNumber?: string | null | undefined;
  items: Line[];
  payments: { paid_on: string; method: string; reference: string | null; amount: number; kind?: string | null }[];
  lang?: PdfLanguage;
  currency?: string | null;
}) {
  const { jsPDF, autoTable } = await load();
  const { company, customer, invoice, items, payments, lang = "en", currency } = args;
  const curr = currency || company?.currency || getActiveCurrency();
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  // 1. Corporate Letterhead Header
  letterheadHeader(doc, company, "TAX INVOICE", "ટેક્સ ઇન્વોઇસ", invoice.invoice_number, lang);

  // 2. Bill To & Metadata Card
  billToCard(
    doc,
    customer,
    [
      ["Invoice Date", fmtDate(invoice.issue_date)],
      ["Due Date", fmtDate(invoice.due_date)],
      ["Order Ref", args.orderNumber ?? "—"],
      ["Status", humanize(invoice.status)],
    ],
    lang,
  );

  // 3. Line Items Table
  const body = items.length
    ? lineRows(items, curr)
    : [["Window furnishings — supply & installation", "Standard", "1", pdfMoney(invoice.subtotal, curr), pdfMoney(invoice.subtotal, curr)]];

  autoTable(doc, {
    startY: 80,
    head: [["Item Description", "Size / Specifications", "Qty", "Rate", "Total Amount"]],
    body,
    theme: "grid",
    headStyles: { fillColor: TEAL, textColor: 255, fontStyle: "bold", fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.5, textColor: NAVY, lineColor: BORDER_COLOR },
    columnStyles: { 2: { halign: "center" }, 3: { halign: "right" }, 4: { halign: "right", fontStyle: "bold" } },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let y = ((doc as any).lastAutoTable?.finalY ?? 120) + 6;
  const tax = company?.tax_label ?? "GST";
  const balance = Math.max(0, Number(invoice.total) - Number(invoice.amount_paid));

  // 4. Totals Block
  y = totalsBlock(doc, y, [
    ["Subtotal", pdfMoney(invoice.subtotal, curr)],
    [tax, pdfMoney(invoice.tax_amount, curr)],
    ["Total Invoice Amount", pdfMoney(invoice.total, curr), true],
    ["Total Paid to Date", pdfMoney(invoice.amount_paid, curr)],
    ["Balance Due", pdfMoney(balance, curr), true],
  ]);

  // 5. Payments History Table
  if (payments.length) {
    autoTable(doc, {
      startY: y,
      head: [["Payment Date", "Payment Method", "Reference", "Amount Paid"]],
      body: payments.map((p) => [
        fmtDate(p.paid_on),
        p.kind === "refund" ? `Refund (${humanize(p.method)})` : humanize(p.method),
        p.reference ?? "—",
        p.kind === "refund" ? `-${pdfMoney(p.amount, curr)}` : pdfMoney(p.amount, curr),
      ]),
      theme: "striped",
      headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.5, textColor: NAVY, cellPadding: 2 },
      columnStyles: { 3: { halign: "right", fontStyle: "bold" } },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = ((doc as any).lastAutoTable?.finalY ?? y) + 6;
  }

  // 6. UPI QR Code, Bank Details & Signature Section
  y = await paymentAndSignBlock(doc, y, company, balance, invoice.invoice_number, lang, curr);

  // 7. Notes & Terms
  y = footerText(doc, y, "Notes", invoice.notes);
  footerText(doc, y, lang === "gu" ? "Terms & Conditions (નિયમો)" : "Terms & Conditions", company?.quote_terms);

  doc.save(`${invoice.invoice_number}.pdf`);
}

export async function receiptPdf(args: {
  company: Company;
  customer: Customer;
  invoice: { invoice_number: string; total: number; amount_paid: number };
  payment: { id: string; paid_on: string; method: string; reference: string | null; amount: number; kind: string };
  lang?: PdfLanguage;
  currency?: string | null;
}) {
  const { jsPDF } = await load();
  const { company, customer, invoice, payment, lang = "en", currency } = args;
  const curr = currency || company?.currency || getActiveCurrency();
  const refund = payment.kind === "refund";
  const number = `${refund ? "RF" : "RC"}-${invoice.invoice_number}-${payment.id.slice(0, 6).toUpperCase()}`;
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  letterheadHeader(
    doc,
    company,
    refund ? "REFUND RECEIPT" : "PAYMENT RECEIPT",
    refund ? "રિફંડ પહોંચ" : "ચુકવણી પહોંચ",
    number,
    lang,
  );

  billToCard(
    doc,
    customer,
    [
      ["Payment Date", fmtDate(payment.paid_on)],
      ["Invoice Ref", invoice.invoice_number],
      ["Method", humanize(payment.method)],
      ["Reference", payment.reference ?? "—"],
    ],
    lang,
  );

  // Big Highlight Badge
  doc.setFillColor(...TEAL);
  doc.roundedRect(14, 82, 182, 22, 2.5, 2.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(refund ? "Amount Refunded" : "Amount Received Successfully", 20, 93);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(pdfMoney(payment.amount, curr), 190, 97, { align: "right" });

  const balance = Math.max(0, Number(invoice.total) - Number(invoice.amount_paid));
  totalsBlock(doc, 112, [
    ["Total Invoice Value", pdfMoney(invoice.total, curr)],
    ["Total Paid to Date", pdfMoney(invoice.amount_paid, curr)],
    ["Balance Remaining", pdfMoney(balance, curr), true],
  ]);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...GREY);
  doc.text(lang === "gu" ? "Thank you for your business. (તમારા સહકાર બદલ આભાર.)" : "Thank you for your business.", 14, 150);

  doc.save(`${number}.pdf`);
}

export type MeasurementPdfItem = {
  room: string;
  window_name: string | null;
  width_mm: number;
  drop_mm: number;
  mount_type: string;
  control_side: string;
  notes: string | null;
};

export async function measurementSheetPdf(args: {
  company: Company;
  customer: Customer;
  scheduledDate?: string | null;
  measurerName?: string | null;
  items: MeasurementPdfItem[];
  lang?: PdfLanguage;
}) {
  const { jsPDF, autoTable } = await load();
  const { company, customer, scheduledDate, measurerName, items, lang = "en" } = args;
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  letterheadHeader(
    doc,
    company,
    "MEASUREMENT SHEET",
    "માપણી પત્રક",
    `MS-${Date.now().toString().slice(-6)}`,
    lang,
  );

  billToCard(
    doc,
    customer,
    [
      ["Measure Date", scheduledDate ? fmtDate(scheduledDate) : "—"],
      ["Measurer", measurerName ?? "Staff"],
      ["Total Windows", String(items.length)],
      ["Site Address", [customer?.address, customer?.suburb].filter(Boolean).join(", ") || "—"],
    ],
    lang,
  );

  const body = items.map((it, idx) => [
    String(idx + 1),
    it.window_name ? `${it.room} - ${it.window_name}` : it.room,
    `${it.width_mm} mm`,
    `${it.drop_mm} mm`,
    `${((it.width_mm * it.drop_mm) / 1000000).toFixed(2)} m²`,
    humanize(it.mount_type),
    humanize(it.control_side),
    it.notes ?? "—",
  ]);

  autoTable(doc, {
    startY: 80,
    head: [["#", "Room / Window", "Width", "Drop", "Area", "Mount", "Control", "Notes"]],
    body,
    theme: "grid",
    headStyles: { fillColor: TEAL, textColor: 255, fontStyle: "bold", fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2, textColor: NAVY, lineColor: BORDER_COLOR },
    columnStyles: { 0: { halign: "center", cellWidth: 8 }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let y = ((doc as any).lastAutoTable?.finalY ?? 130) + 12;
  if (y > 245) {
    doc.addPage();
    y = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text("Site Measurement Verification / સાઇટ માપણી ચકાસણી", 14, y);

  doc.setDrawColor(...BORDER_COLOR);
  doc.line(14, y + 16, 80, y + 16);
  doc.line(120, y + 16, 186, y + 16);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text(lang === "gu" ? "માપનારની સહી (Measurer Sign)" : "Measurer Signature", 14, y + 20);
  doc.text(lang === "gu" ? "ગ્રાહકની સહી (Customer Sign)" : "Customer Signature", 120, y + 20);

  doc.save(`Measurement_Sheet_${customer?.full_name?.replace(/\s+/g, "_") ?? "Site"}.pdf`);
}

export type OrderPdfItem = {
  description: string;
  room?: string | null;
  pricing_method?: string;
  width_mm?: number;
  drop_mm?: number;
  fullness?: number;
  quantity?: number;
  unit_price?: number;
  line_total?: number;
};

export async function orderJobCardPdf(args: {
  company: Company;
  customer: Customer;
  order: {
    order_number: string;
    order_date: string;
    expected_date?: string | null;
    status: string;
    notes?: string | null;
    subtotal: number;
    tax_amount: number;
    total: number;
  };
  quoteNumber?: string | null;
  items: OrderPdfItem[];
  lang?: PdfLanguage;
  currency?: CurrencyCode;
}) {
  const { jsPDF, autoTable } = await load();
  const { company, customer, order, quoteNumber, items, lang = "en" } = args;
  const cur = args.currency ?? getActiveCurrency();
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  letterheadHeader(
    doc,
    company,
    "WORKROOM JOB SHEET",
    "ઓર્ડર જોબ શીટ",
    order.order_number,
    lang,
  );

  billToCard(
    doc,
    customer,
    [
      ["Order Date", fmtDate(order.order_date)],
      ["Expected Date", order.expected_date ? fmtDate(order.expected_date) : "—"],
      ["Quotation Ref", quoteNumber ?? "—"],
      ["Status", humanize(order.status)],
    ],
    lang,
  );

  const body = items.map((it, idx) => [
    String(idx + 1),
    it.room ? `${it.room} - ${it.description}` : it.description,
    it.width_mm && it.drop_mm ? `${it.width_mm} × ${it.drop_mm} mm` : "—",
    it.fullness ? `${it.fullness}×` : "1×",
    String(it.quantity ?? 1),
    pdfMoney(it.line_total ?? 0, cur),
  ]);

  autoTable(doc, {
    startY: 80,
    head: [["#", "Room & Specification", "Dimensions (W × D)", "Fullness", "Qty", "Amount"]],
    body: body.length ? body : [["1", "Curtain & Blind Order", "As Specified", "1×", "1", pdfMoney(order.subtotal, cur)]],
    theme: "grid",
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2.2, textColor: NAVY, lineColor: BORDER_COLOR },
    columnStyles: {
      0: { halign: "center", cellWidth: 8 },
      2: { halign: "center" },
      3: { halign: "center" },
      4: { halign: "center", cellWidth: 10 },
      5: { halign: "right" },
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let y = ((doc as any).lastAutoTable?.finalY ?? 130) + 8;
  if (y > 230) {
    doc.addPage();
    y = 20;
  }

  // Workroom Quality Checklist Box
  doc.setDrawColor(...BORDER_COLOR);
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(14, y, 182, 28, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text(lang === "gu" ? "ઉત્પાદન અને ગુણવત્તા ચકાસણી સૂચિ (Workroom QC)" : "Workroom Manufacturing & QC Checklist", 18, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text("[  ] Fabric & Color Verified", 18, y + 13);
  doc.text("[  ] Precision Cutting Done", 18, y + 20);

  doc.text("[  ] Heading & Pleats Sewn", 80, y + 13);
  doc.text("[  ] Bottom Hem & Weights Checked", 80, y + 20);

  doc.text("[  ] Tracks & Brackets Packaged", 140, y + 13);
  doc.text("[  ] Ready for Installation", 140, y + 20);

  y += 36;
  if (y > 240) {
    doc.addPage();
    y = 20;
  }

  // Signatures
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text("Workroom Sign-off / ઓર્ડર કામગીરી પુષ્ટિ", 14, y);

  doc.setDrawColor(...BORDER_COLOR);
  doc.line(14, y + 16, 80, y + 16);
  doc.line(120, y + 16, 186, y + 16);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text(lang === "gu" ? "ઉત્પાદન સંચાલકની સહી (Workroom Master)" : "Workroom Supervisor Signature", 14, y + 20);
  doc.text(lang === "gu" ? "ઇન્સ્ટોલરની સહી (Fitter Signature)" : "Fitter / Installer Signature", 120, y + 20);

  doc.save(`Job_Sheet_${order.order_number}_${customer?.full_name?.replace(/\s+/g, "_") ?? "Order"}.pdf`);
}
export async function productionJobCardPdf(args: {
  orderNumber: string;
  customerName: string;
  deliveryDate: string | null;
  jobs: Array<{
    title: string;
    stage: string;
    priority: string;
    notes: string | null;
  }>;
}) {
  const { jsPDF, autoTable } = await load();
  const doc = new jsPDF({ unit: "pt", format: "a4" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(24, 34, 58);
  doc.text("WORKROOM PRODUCTION JOB CARD", 40, 50);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(110, 118, 135);
  doc.text(`Order Number: ${args.orderNumber}`, 40, 75);
  doc.text(`Customer: ${args.customerName}`, 40, 90);
  doc.text(`Target Completion: ${args.deliveryDate || "TBD"}`, 40, 105);

  autoTable(doc, {
    startY: 125,
    head: [["#", "Item / Room", "Stage", "Priority", "Cutting & Making Specs", "Sign-off"]],
    body: args.jobs.map((j, i) => [
      String(i + 1),
      j.title,
      humanize(j.stage),
      j.priority.toUpperCase(),
      j.notes || "—",
      "[   ] QA Passed",
    ]),
    theme: "striped",
    headStyles: { fillColor: [38, 150, 145], textColor: [255, 255, 255] },
    styles: { fontSize: 9, cellPadding: 6 },
    columnStyles: {
      0: { cellWidth: 25 },
      1: { cellWidth: 120 },
      2: { cellWidth: 80 },
      3: { cellWidth: 60 },
      4: { cellWidth: 160 },
      5: { cellWidth: 80 },
    },
  });

  doc.save(`JobCard-${args.orderNumber}.pdf`);
}
export async function installationRunSheetPdf(args: {
  installationId: string;
  orderNumber: string;
  customerName: string;
  customerPhone?: string | null;
  address?: string | null;
  scheduledDate: string;
  timeSlot: string;
  installerName?: string | null;
  notes?: string | null;
  items?: Array<{
    room?: string | null;
    description: string;
    width_mm?: number;
    drop_mm?: number;
    quantity?: number;
  }>;
}) {
  const { jsPDF, autoTable } = await load();
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  // Header banner
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 210, 32, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("INSTALLATION & DELIVERY RUN SHEET", 14, 15);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text(`Order: ${args.orderNumber}  ·  Date: ${fmtDate(args.scheduledDate, "EEE d MMM yyyy")} (${humanize(args.timeSlot)})`, 14, 23);

  // Customer & Site details box
  doc.setTextColor(30, 30, 30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Job & Site Details", 14, 42);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Customer: ${args.customerName}`, 14, 49);
  doc.text(`Phone: ${args.customerPhone || "—"}`, 14, 55);
  doc.text(`Installer: ${args.installerName || "Unassigned"}`, 14, 61);

  doc.text(`Site Address:`, 110, 49);
  const splitAddress = doc.splitTextToSize(args.address || "No address provided", 85);
  doc.text(splitAddress, 110, 55);

  if (args.notes) {
    doc.text(`Special Notes: ${args.notes}`, 14, 69);
  }

  // Items table
  const startY = args.notes ? 76 : 68;
  const tableData = (args.items && args.items.length > 0)
    ? args.items.map((it, i) => [
        (i + 1).toString(),
        it.room || "Room",
        it.description,
        it.width_mm && it.drop_mm ? `${it.width_mm} x ${it.drop_mm} mm` : "—",
        (it.quantity || 1).toString(),
        "[   ] Pass",
      ])
    : [["1", "All items", "Install complete curtains / blinds as specified", "—", "1", "[   ] Pass"]];

  autoTable(doc, {
    startY,
    head: [["#", "Room", "Item Description", "Size (W x D)", "Qty", "Sign-off"]],
    body: tableData,
    theme: "striped",
    headStyles: { fillColor: TEAL, textColor: 255, fontStyle: "bold", fontSize: 9 },
    bodyStyles: { fontSize: 8.5 },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 18;

  // Signatures section
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Customer Acceptance & Sign-off", 14, finalY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(
    "I confirm that all curtains/blinds have been fitted, demonstrated, and received in satisfactory condition.",
    14,
    finalY + 6
  );

  doc.rect(14, finalY + 12, 85, 25);
  doc.text("Customer Signature: ______________________", 16, finalY + 32);

  doc.rect(110, finalY + 12, 85, 25);
  doc.text("Installer Signature: ______________________", 112, finalY + 32);

  doc.text("Date: ____ / ____ / ________", 14, finalY + 43);
  doc.text("Date: ____ / ____ / ________", 110, finalY + 43);

  doc.save(`RunSheet-${args.orderNumber}-${args.scheduledDate}.pdf`);
}


