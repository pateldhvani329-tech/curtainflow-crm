import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle, Phone } from "lucide-react";
import { ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { StatusBadge } from "@/components/crm/status-badge";
import { AU_STATES, CUSTOMER_TYPES, WRITE_ROLES } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/customers/")({
  head: () => pageHead("Customers", "Manage residential and commercial customers and their order history."),
  component: () => <ResourcePage config={config} />,
});

const config: ResourceConfig = {
  table: "customers",
  select: "*",
  title: "Customers",
  description: "Every client, their contact details and full order history.",
  singular: "Customer",
  orderBy: { column: "created_at" },
  writeRoles: WRITE_ROLES.customers,
  onCreated: (row) => {
  window.location.href = `/enquiries?customerId=${encodeURIComponent(row.id)}`;
},
  search: (r) => `${r.full_name} ${r.customer_code} ${r.email ?? ""} ${r.phone ?? ""} ${r.suburb ?? ""}`,
  filters: [
    { key: "customer_type", label: "Types", options: CUSTOMER_TYPES },
    { key: "state", label: "States", options: AU_STATES },
  ],
  rowLink: (r) => ({ to: "/customers/$customerId", params: { customerId: r.id } }),
  columns: [
    {
      key: "full_name",
      label: "Customer",
      sort: (r) => r.full_name,
      render: (r) => (
        <span className="block">
          <span className="block">{r.full_name}</span>
          <span className="text-xs font-normal text-muted-foreground">{r.customer_code}</span>
        </span>
      ),
    },
    {
      key: "contact",
      label: "Contact",
      sort: (r) => r.email ?? "",
      csv: (r) => `${r.email ?? ""} ${r.phone ?? ""}`,
      render: (r) => {
        const clean = r.phone?.replace(/\D/g, "");
        return (
          <span className="block text-sm">
            <span className="block">{r.email ?? "—"}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
              {r.phone ? (
                <>
                  <a
                    href={`tel:${r.phone}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-0.5 hover:text-foreground"
                    title={`Call ${r.phone}`}
                  >
                    <Phone className="size-3" />
                    <span>{r.phone}</span>
                  </a>
                  {clean && (
                    <a
                      href={`https://wa.me/${clean}?text=${encodeURIComponent(`Hello ${r.full_name}, this is CurtainFlow...`)}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-emerald-600 hover:text-emerald-700"
                      title="WhatsApp message"
                    >
                      <MessageCircle className="size-3.5" />
                    </a>
                  )}
                </>
              ) : (
                "—"
              )}
            </span>
          </span>
        );
      },
    },
    { key: "suburb", label: "Location", sort: (r) => r.suburb ?? "", render: (r) => [r.suburb, r.state].filter(Boolean).join(", ") || "—" },
    { key: "customer_type", label: "Type", render: (r) => <StatusBadge value={r.customer_type} /> },
    { key: "created_at", label: "Added", sort: (r) => r.created_at, render: (r) => fmtDate(r.created_at) },
  ],
  fields: [
    { name: "full_name", label: "Full name / business", type: "text", required: true, full: true },
    { name: "email", label: "Email", type: "email" },
    { name: "phone", label: "Phone", type: "tel" },
    { name: "address", label: "Street address", type: "text", full: true },
    { name: "suburb", label: "Suburb", type: "text" },
    { name: "state", label: "State", type: "select", options: AU_STATES },
    { name: "postcode", label: "Postcode", type: "text" },
    { name: "customer_type", label: "Customer type", type: "select", options: CUSTOMER_TYPES, required: true, defaultValue: "residential" },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
};
