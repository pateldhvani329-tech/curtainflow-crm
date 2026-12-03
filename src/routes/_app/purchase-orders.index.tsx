import { useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { StatusBadge } from "@/components/crm/status-badge";
import { PO_STATUSES, WRITE_ROLES } from "@/lib/constants";
import { addDaysISO, daysFromToday, fmtDate, money, todayISO } from "@/lib/format";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/purchase-orders/")({
  head: () => pageHead("Supplier orders", "Purchase orders for fabrics and materials with expected delivery and receiving into stock."),
  component: PurchaseOrdersPage,
});

function PurchaseOrdersPage() {
  const navigate = useNavigate();
  const config = useMemo<ResourceConfig>(
    () => ({
      table: "purchase_orders",
      select: "*, supplier:suppliers(name), order:orders(order_number)",
      title: "Supplier orders",
      description: "Purchase orders sent to suppliers and deliveries received.",
      singular: "Supplier order",
      orderBy: { column: "created_at" },
      writeRoles: WRITE_ROLES.purchase_orders,
      search: (r) => `${r.po_number} ${r.supplier?.name ?? ""} ${r.order?.order_number ?? ""}`,
      filters: [{ key: "status", label: "Statuses", options: PO_STATUSES }],
      rowLink: (r) => ({ to: "/purchase-orders/$poId", params: { poId: r.id } }),
      onCreated: (r) => void navigate({ to: "/purchase-orders/$poId", params: { poId: r.id } }),
      columns: [
        {
          key: "po_number",
          label: "Order",
          render: (r) => (
            <span className="block">
              <span className="block font-semibold">{r.po_number}</span>
              <span className="text-xs text-muted-foreground">{r.supplier?.name}</span>
            </span>
          ),
          csv: (r) => `${r.po_number} ${r.supplier?.name ?? ""}`,
        },
        { key: "order_date", label: "Ordered", render: (r) => fmtDate(r.order_date) },
        {
          key: "expected_date",
          label: "Expected",
          sort: (r) => r.expected_date ?? "9999",
          render: (r) => {
            const d = daysFromToday(r.expected_date);
            const late = d !== null && d < 0 && !["received", "cancelled"].includes(r.status);
            return <span className={late ? "font-semibold text-danger" : ""}>{fmtDate(r.expected_date)}</span>;
          },
        },
        { key: "total", label: "Total", sort: (r) => Number(r.total), render: (r) => <span className="tabular">{money(r.total)}</span> },
        {
          key: "amount_paid",
          label: "Owing",
          sort: (r) => Number(r.total) - Number(r.amount_paid),
          render: (r) => <span className="tabular">{money(Math.max(0, Number(r.total) - Number(r.amount_paid)))}</span>,
        },
        { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
      ],
      fields: [
        { name: "supplier_id", label: "Supplier", type: "select", lookup: "suppliers", required: true, full: true },
        { name: "order_id", label: "For customer order (optional)", type: "select", lookup: "orders", full: true },
        { name: "status", label: "Status", type: "select", options: PO_STATUSES, required: true, defaultValue: "draft" },
        { name: "order_date", label: "Order date", type: "date", required: true, defaultValue: () => todayISO() },
        { name: "expected_date", label: "Expected delivery", type: "date", defaultValue: () => addDaysISO(14) },
        { name: "amount_paid", label: "Paid to supplier ($)", type: "number", step: "0.01", min: 0, defaultValue: 0 },
        { name: "notes", label: "Notes", type: "textarea" },
      ],
      emptyHint: "Create a supplier order, then add the fabrics and materials you need.",
    }),
    [navigate],
  );
  return <ResourcePage config={config} />;
}
