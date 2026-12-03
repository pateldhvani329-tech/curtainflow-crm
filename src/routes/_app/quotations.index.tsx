import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { StatusBadge } from "@/components/crm/status-badge";
import { QUOTE_STATUSES, WRITE_ROLES } from "@/lib/constants";
import { addDaysISO, daysFromToday, fmtDate, money, todayISO } from "@/lib/format";
import { lineTotal, quoteTotals } from "@/lib/quote-calc";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/quotations/")({
  head: () => pageHead("Quotations", "Create curtain and blind quotations with automatic m² and fullness pricing."),
  component: QuotationsPage,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveQuoteTotal(r: any): number {
  if (Number(r.total) > 0) return Number(r.total);
  const items = r.quotation_items ?? [];
  if (!items.length) return Number(r.total ?? 0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sub = items.reduce((acc: number, it: any) => {
    const lt = Number(it.line_total);
    if (lt > 0) return acc + lt;
    return (
      acc +
      lineTotal({
        pricing_method: it.pricing_method ?? "unit",
        width_mm: Number(it.width_mm) || 0,
        drop_mm: Number(it.drop_mm) || 0,
        fullness: Number(it.fullness) || 1,
        quantity: Number(it.quantity) || 0,
        unit_price: Number(it.unit_price) || 0,
      })
    );
  }, 0);
  return quoteTotals(sub, Number(r.discount_percent ?? 0), Number(r.tax_percent ?? 0)).total;
}

function QuotationsPage() {
  const navigate = useNavigate();
  const config: ResourceConfig = {
    table: "quotations",
    select: "*, customer:customers(full_name), quotation_items(id, pricing_method, width_mm, drop_mm, fullness, quantity, unit_price, line_total)",
    title: "Quotations",
    description: "Quotes with automatic pricing, discounts, GST and PDF export.",
    singular: "Quotation",
    orderBy: { column: "created_at" },
    writeRoles: WRITE_ROLES.quotations,
    search: (r) => `${r.quote_number} ${r.customer?.full_name ?? ""}`,
    filters: [{ key: "status", label: "Statuses", options: QUOTE_STATUSES }],
    rowLink: (r) => ({ to: "/quotations/$quoteId", params: { quoteId: r.id } }),
    onCreated: (row) => void navigate({ to: "/quotations/$quoteId", params: { quoteId: row.id } }),
    emptyHint: "Create a quotation, then add windows and products to it.",
    columns: [
      { key: "quote_number", label: "Quote", render: (r) => r.quote_number },
      { key: "customer", label: "Customer", sort: (r) => r.customer?.full_name ?? "", render: (r) => r.customer?.full_name ?? "—" },
      { key: "issue_date", label: "Issued", sort: (r) => r.issue_date, render: (r) => fmtDate(r.issue_date) },
      {
        key: "valid_until",
        label: "Valid until",
        sort: (r) => r.valid_until,
        render: (r) => {
          const d = daysFromToday(r.valid_until);
          const warn = ["draft", "sent"].includes(r.status) && d !== null && d < 0;
          return <span className={warn ? "font-semibold text-danger" : ""}>{fmtDate(r.valid_until)}</span>;
        },
      },
      { key: "items", label: "Lines", sort: (r) => r.quotation_items?.length ?? 0, render: (r) => r.quotation_items?.length ?? 0 },
      {
        key: "total",
        label: "Total",
        className: "text-right",
        sort: (r) => resolveQuoteTotal(r),
        render: (r) => <span className="tabular font-semibold">{money(resolveQuoteTotal(r))}</span>,
      },
      { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
    ],
    fields: [
      { name: "customer_id", label: "Customer", type: "select", lookup: "customers", required: true, full: true },
      { name: "enquiry_id", label: "Related enquiry", type: "select", lookup: "enquiries", full: true },
      { name: "status", label: "Status", type: "select", options: QUOTE_STATUSES, required: true, defaultValue: "draft" },
      { name: "issue_date", label: "Issue date", type: "date", required: true, defaultValue: () => todayISO() },
      { name: "valid_until", label: "Valid until", type: "date", required: true, defaultValue: () => addDaysISO(30) },
      { name: "discount_percent", label: "Discount %", type: "number", min: 0, max: 100, step: "0.01", defaultValue: 0 },
      { name: "tax_percent", label: "GST %", type: "number", min: 0, step: "0.01", defaultValue: 10 },
      { name: "notes", label: "Notes for customer", type: "textarea" },
    ],
    transform: (p) => ({ ...p, discount_percent: p.discount_percent ?? 0, tax_percent: p.tax_percent ?? 10 }),
  };
  return <ResourcePage config={config} />;
}
