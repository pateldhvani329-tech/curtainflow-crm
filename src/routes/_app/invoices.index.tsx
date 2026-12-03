import { createFileRoute } from "@tanstack/react-router";
import { ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { invoiceState } from "@/lib/invoice";
import { StatusBadge } from "@/components/crm/status-badge";
import { WRITE_ROLES } from "@/lib/constants";
import { addDaysISO, fmtDate, money, todayISO } from "@/lib/format";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/invoices/")({
  head: () => pageHead("Invoices & Payments", "Issue tax invoices, record payments and track outstanding balances."),
  component: () => <ResourcePage config={config} />,
});


const config: ResourceConfig = {
  table: "invoices",
  select: "*, customer:customers(full_name), order:orders(order_number)",
  title: "Invoices & Payments",
  description: "Tax invoices, payments received and balances owing.",
  singular: "Invoice",
  orderBy: { column: "created_at" },
  writeRoles: WRITE_ROLES.invoices,
  search: (r) => `${r.invoice_number} ${r.customer?.full_name ?? ""} ${r.order?.order_number ?? ""}`,
  filters: [
    {
      key: "state",
      label: "Statuses",
      options: [
        { value: "unpaid", label: "Unpaid" },
        { value: "partial", label: "Partial" },
        { value: "overdue", label: "Overdue" },
        { value: "paid", label: "Paid" },
      ],
      get: invoiceState,
    },
  ],
  rowLink: (r) => ({ to: "/invoices/$invoiceId", params: { invoiceId: r.id } }),
  emptyHint: "Create invoices from an order, or add one here.",
  columns: [
    { key: "invoice_number", label: "Invoice", render: (r) => r.invoice_number },
    { key: "customer", label: "Customer", sort: (r) => r.customer?.full_name ?? "", render: (r) => r.customer?.full_name ?? "—" },
    { key: "issue_date", label: "Issued", sort: (r) => r.issue_date, render: (r) => fmtDate(r.issue_date) },
    { key: "due_date", label: "Due", sort: (r) => r.due_date, render: (r) => fmtDate(r.due_date) },
    { key: "total", label: "Total", className: "text-right", sort: (r) => Number(r.total), render: (r) => <span className="tabular font-semibold">{money(r.total)}</span> },
    {
      key: "balance",
      label: "Balance",
      className: "text-right",
      sort: (r) => Number(r.total) - Number(r.amount_paid),
      render: (r) => <span className="tabular">{money(Math.max(0, Number(r.total) - Number(r.amount_paid)))}</span>,
    },
    { key: "status", label: "Status", sort: invoiceState, render: (r) => <StatusBadge value={invoiceState(r)} /> },
  ],
  fields: [
    { name: "customer_id", label: "Customer", type: "select", lookup: "customers", required: true },
    {
      name: "order_id",
      label: "Order",
      type: "select",
      lookup: "orders",
      help: "Selecting a customer automatically selects their latest order. You can choose a different order here.",
    },
    { name: "issue_date", label: "Issue date", type: "date", required: true, defaultValue: () => todayISO() },
    { name: "due_date", label: "Due date", type: "date", required: true, defaultValue: () => addDaysISO(14) },
    { name: "subtotal", label: "Subtotal (ex GST)", type: "number", min: 0, step: "0.01", required: true },
    { name: "tax_amount", label: "GST amount", type: "number", min: 0, step: "0.01", required: true },
    { name: "total", label: "Invoice total", type: "number", min: 0, step: "0.01", readOnly: true, defaultValue: 0 },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
  transform: (p) => ({ ...p, total: Math.round((Number(p.subtotal ?? 0) + Number(p.tax_amount ?? 0)) * 100) / 100 }),
};
