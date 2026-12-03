import { createFileRoute } from "@tanstack/react-router";
import { ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { WRITE_ROLES } from "@/lib/constants";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/suppliers/")({
  head: () => pageHead("Suppliers", "Fabric and hardware suppliers, contacts and lead times."),
  component: () => <ResourcePage config={config} />,
});

const config: ResourceConfig = {
  table: "suppliers",
  select: "*, products(count)",
  title: "Suppliers",
  description: "Fabric houses and hardware suppliers you buy from.",
  singular: "Supplier",
  orderBy: { column: "name", ascending: true },
  writeRoles: WRITE_ROLES.suppliers,
  rowLink: (r) => ({
    to: "/suppliers/$supplierId",
    params: { supplierId: r.id },
  }),
  search: (r) => `${r.name} ${r.contact_person ?? ""} ${r.email ?? ""} ${r.address ?? ""}`,
  columns: [
    { key: "name", label: "Supplier", render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: "contact_person", label: "Contact", render: (r) => r.contact_person ?? "—" },
    {
      key: "email",
      label: "Email / phone",
      render: (r) => (
        <span className="block text-sm">
          <span className="block">{r.email ?? "—"}</span>
          <span className="text-xs text-muted-foreground">{r.phone}</span>
        </span>
      ),
    },
    { key: "address", label: "Location", render: (r) => r.address ?? "—" },
    { key: "lead_time_days", label: "Lead time", sort: (r) => r.lead_time_days, render: (r) => `${r.lead_time_days} days` },
    { key: "products", label: "Products", sort: (r) => r.products?.[0]?.count ?? 0, render: (r) => r.products?.[0]?.count ?? 0 },
  ],
  fields: [
    { name: "name", label: "Supplier name", type: "text", required: true, full: true },
    { name: "contact_person", label: "Contact person", type: "text" },
    { name: "email", label: "Email", type: "email" },
    { name: "phone", label: "Phone", type: "tel" },
    { name: "lead_time_days", label: "Lead time (days)", type: "number", min: 0, required: true, defaultValue: 14 },
    { name: "address", label: "Address", type: "text", full: true },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
};
