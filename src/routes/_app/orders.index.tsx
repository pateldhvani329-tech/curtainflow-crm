import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, MessageCircle, Phone } from "lucide-react";
import { InlineSelect, ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { ORDER_STATUSES, WRITE_ROLES } from "@/lib/constants";
import { fmtDate, money, todayISO } from "@/lib/format";
import { syncAcceptedQuotesToOrders } from "@/lib/order-management";
import { daysOverdue, isOrderOverdue, orderWhatsAppMessage } from "@/lib/order-utils";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/orders/")({
  head: () => pageHead("Orders", "Track confirmed curtain and blind orders from production through to installation."),
  component: OrdersPage,
});

function OrdersPage() {
  const qc = useQueryClient();

  useEffect(() => {
    let active = true;
    void syncAcceptedQuotesToOrders().then((count) => {
      if (active && count > 0) {
        toast.success(`${count} approved quotation(s) automatically added to Orders`);
        void qc.invalidateQueries({ queryKey: ["dashboard"] });
        void qc.invalidateQueries({ queryKey: ["orders"] });
        void qc.invalidateQueries({ queryKey: ["quotations"] });
      }
    });
    return () => {
      active = false;
    };
  }, [qc]);

  return <ResourcePage config={config} />;
}

const config: ResourceConfig = {
  table: "orders",
  select: "*, customer:customers(id, full_name, phone), quotation:quotations(id, quote_number)",
  title: "Orders",
  description: "Confirmed jobs and their progress from workroom to install.",
  singular: "Order",
  orderBy: { column: "created_at" },
  writeRoles: WRITE_ROLES.orders,
  search: (r) => `${r.order_number} ${r.customer?.full_name ?? ""} ${r.quotation?.quote_number ?? ""}`,
  filters: [{ key: "status", label: "Statuses", options: ORDER_STATUSES }],
  rowLink: (r) => ({ to: "/orders/$orderId", params: { orderId: r.id } }),
  emptyHint: "Orders are usually created from an accepted quotation.",
  columns: [
    { key: "order_number", label: "Order", render: (r) => <span className="font-semibold">{r.order_number}</span> },
    {
      key: "customer",
      label: "Customer",
      sort: (r) => r.customer?.full_name ?? "",
      render: (r) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <Link to="/customers/$customerId" params={{ customerId: r.customer_id }} className="font-medium hover:text-primary hover:underline">
            {r.customer?.full_name ?? "—"}
          </Link>
          {r.customer?.phone && (
            <span className="inline-flex items-center gap-1">
              <a href={`tel:${r.customer.phone}`} title={`Call ${r.customer.phone}`} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                <Phone className="size-3.5" />
              </a>
              <button
                type="button"
                title="Send order status on WhatsApp"
                className="rounded p-1 text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700"
                onClick={() => {
                  const msg = orderWhatsAppMessage({
                    customerName: r.customer?.full_name,
                    orderNumber: r.order_number,
                    status: r.status,
                    expectedDate: r.expected_date,
                    total: Number(r.total),
                  });
                  window.open(`https://wa.me/${r.customer.phone.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`, "_blank");
                }}
              >
                <MessageCircle className="size-3.5" />
              </button>
            </span>
          )}
        </div>
      ),
    },
    {
      key: "quotation",
      label: "Quote",
      render: (r) =>
        r.quotation ? (
          <Link
            to="/quotations/$quoteId"
            params={{ quoteId: r.quotation.id }}
            onClick={(e) => e.stopPropagation()}
            className="text-xs font-medium text-primary hover:underline"
          >
            {r.quotation.quote_number}
          </Link>
        ) : (
          "—"
        ),
    },
    { key: "order_date", label: "Ordered", sort: (r) => r.order_date, render: (r) => fmtDate(r.order_date) },
    {
      key: "expected_date",
      label: "Expected",
      sort: (r) => r.expected_date ?? "",
      render: (r) => {
        const overdue = isOrderOverdue(r.expected_date, r.status);
        const days = daysOverdue(r.expected_date, r.status);
        return (
          <div className="flex items-center gap-1.5">
            <span className={overdue ? "font-semibold text-amber-600 dark:text-amber-400" : ""}>{fmtDate(r.expected_date)}</span>
            {overdue && (
              <span title={`Overdue by ${days} day(s)`} className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="size-2.5" /> {days}d
              </span>
            )}
          </div>
        );
      },
    },
    { key: "total", label: "Total", className: "text-right", sort: (r) => Number(r.total), render: (r) => <span className="tabular font-semibold">{money(r.total)}</span> },
    { key: "status", label: "Status", render: (r, ctx) => <InlineSelect value={r.status} options={ORDER_STATUSES} ctx={ctx} field="status" /> },
  ],
  fields: [
    { name: "customer_id", label: "Customer", type: "select", lookup: "customers", required: true, full: true },
    { name: "status", label: "Status", type: "select", options: ORDER_STATUSES, required: true, defaultValue: "confirmed" },
    { name: "order_date", label: "Order date", type: "date", required: true, defaultValue: () => todayISO() },
    { name: "expected_date", label: "Expected completion", type: "date" },
    { name: "subtotal", label: "Subtotal (ex GST)", type: "number", min: 0, step: "0.01", required: true },
    { name: "tax_amount", label: "GST amount", type: "number", min: 0, step: "0.01", required: true, help: "Usually 10% of the subtotal." },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
  transform: (p) => ({ ...p, total: Math.round((Number(p.subtotal ?? 0) + Number(p.tax_amount ?? 0)) * 100) / 100 }),
};
