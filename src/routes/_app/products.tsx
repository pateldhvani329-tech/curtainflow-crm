import { createFileRoute } from "@tanstack/react-router";
import { ResourcePage, type ResourceConfig, type Row } from "@/components/crm/resource-page";
import { StatusBadge } from "@/components/crm/status-badge";
import {
  PRICING_METHODS,
  PRODUCT_CATEGORIES,
  WRITE_ROLES,
  humanize,
  toOptions,
} from "@/lib/constants";
import { money } from "@/lib/format";
import { pageHead } from "@/lib/seo";

const FABRIC_TYPES = toOptions([
  "sheer",
  "blockout",
  "dimout",
  "thermal",
  "linen",
  "velvet",
  "sunscreen",
]);
const PRODUCT_MATERIALS = toOptions([
  "linen",
  "polyester",
  "cotton",
  "velvet",
  "timber",
  "aluminium",
  "PVC",
]);
const FABRIC_PATTERNS = toOptions([
  "plain",
  "textured",
  "striped",
  "floral",
  "geometric",
  "botanical",
  "herringbone",
]);
const PRODUCT_BRANDS = toOptions([
  "Warwick Fabrics",
  "Wilson Fabrics",
  "Silent Gliss",
  "Luxaflex Trade",
  "Rowley Hardware",
]);

export const Route = createFileRoute("/_app/products")({
  head: () => pageHead("Fabrics & Products", "Fabric, blind, track and accessory catalogue with pricing and stock levels."),
  component: () => <ResourcePage config={config} />,
});

const isLow = (r: Row) => r.category !== "service" && Number(r.stock_qty) <= Number(r.reorder_level);

const config: ResourceConfig = {
  table: "products",
  select: "id, name, sku, category, supplier_id, color, pricing_method, unit_price, stock_qty, reorder_level, is_active, notes, created_at, fabric_type, material, fabric_width, pattern, brand, supplier:suppliers(name)",
  title: "Fabrics & Products",
  description: "Your catalogue of fabrics, blinds, tracks and accessories.",
  singular: "Product",
  orderBy: { column: "name", ascending: true },
  writeRoles: WRITE_ROLES.products,
  search: (r) =>
  `${r.name} ${r.sku ?? ""} ${r.color ?? ""} ${r.fabric_type ?? ""} ${r.material ?? ""} ${r.pattern ?? ""} ${r.brand ?? ""} ${r.supplier?.name ?? ""}`,
  filters: [
    { key: "category", label: "Categories", options: PRODUCT_CATEGORIES },
    {
      key: "stock",
      label: "Stock",
      options: [
        { value: "low", label: "Low stock" },
        { value: "ok", label: "In stock" },
      ],
      get: (r) => (isLow(r) ? "low" : "ok"),
    },
  ],
  columns: [
    {
      key: "name",
      label: "Product",
      render: (r) => (
        <span className="block">
          <span className="block font-semibold">{r.name}</span>
          <span className="text-xs text-muted-foreground">
            {r.sku ?? "—"}
            {r.color ? ` · ${r.color}` : ""}
          </span>
        </span>
      ),
    },
    { key: "category", label: "Category", render: (r) => humanize(r.category) },
    { key: "supplier", label: "Supplier", sort: (r) => r.supplier?.name ?? "", render: (r) => r.supplier?.name ?? "—" },
    {
      key: "unit_price",
      label: "Price",
      sort: (r) => Number(r.unit_price),
      className: "text-right",
      render: (r) => (
        <span className="tabular font-semibold">
          {money(r.unit_price)}
          <span className="text-xs font-normal text-muted-foreground">{r.pricing_method === "sqm" ? "/m²" : "/unit"}</span>
        </span>
      ),
    },
    {
      key: "stock_qty",
      label: "Stock",
      sort: (r) => Number(r.stock_qty),
      render: (r) =>
        r.category === "service" ? (
          "—"
        ) : (
          <span className="flex items-center gap-2">
            <span className="tabular">{Number(r.stock_qty)}</span>
            {isLow(r) && <StatusBadge value="low" tone="danger" label="Low" />}
          </span>
        ),
    },
    { key: "is_active", label: "Status", render: (r) => <StatusBadge value={r.is_active ? "active" : "inactive"} tone={r.is_active ? "success" : "neutral"} /> },
  ],
  fields: [
    { name: "name", label: "Product name", type: "select", lookup: "product_names", required: true, full: true },
    { name: "sku", label: "SKU", type: "text" },
    { name: "category", label: "Category", type: "select", options: PRODUCT_CATEGORIES, required: true, defaultValue: "fabric" },
    { name: "supplier_id", label: "Supplier", type: "select", lookup: "suppliers" },
    { name: "color", label: "Colour", type: "text" },
    { name: "pricing_method", label: "Pricing method", type: "select", options: PRICING_METHODS, required: true, defaultValue: "sqm" },
    { name: "unit_price", label: "Price (ex GST)", type: "number", required: true, min: 0, step: "0.01" },
    { name: "stock_qty", label: "Stock quantity", type: "number", min: 0, step: "0.01", defaultValue: 0 },
    { name: "reorder_level", label: "Reorder level", type: "number", min: 0, step: "0.01", defaultValue: 0 },
    { name: "is_active", label: "Active (available for quotes)", type: "checkbox", defaultValue: true },
    { name: "notes", label: "Notes", type: "textarea" },
    { name: "fabric_type", label: "Fabric Type", type: "select", options: FABRIC_TYPES },
    { name: "material", label: "Material", type: "select", options: PRODUCT_MATERIALS },
    { name: "fabric_width", label: "Fabric Width (mm)", type: "number", min: 0, step: "0.01" },
    { name: "pattern", label: "Pattern", type: "select", options: FABRIC_PATTERNS },
    { name: "brand", label: "Brand", type: "select", options: PRODUCT_BRANDS },
  ],
  transform: (p) => ({ ...p, stock_qty: p.stock_qty ?? 0, reorder_level: p.reorder_level ?? 0 }),
};
