import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, PackageCheck, Plus, Send, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PO_STATUSES, WRITE_ROLES } from "@/lib/constants";
import { fmtDate, money } from "@/lib/format";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DetailRow, EmptyState, SectionCard } from "@/components/crm/page-header";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { StatusBadge } from "@/components/crm/status-badge";

export const Route = createFileRoute("/_app/purchase-orders/$poId")({
  head: () => pageHead("Supplier order", "Supplier purchase order with items, delivery and payment status."),
  component: PurchaseOrderDetail,
});

function PurchaseOrderDetail() {
  const { poId } = Route.useParams();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(false);
  const canWrite = can(WRITE_ROLES.purchase_orders);

  const po = useQuery({
    queryKey: ["purchase_orders", poId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*, supplier:suppliers(*), order:orders(id, order_number), items:purchase_order_items(*, product:products(name, color))")
        .eq("id", poId)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const products = useQuery({
    queryKey: ["products", "for-po"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id, name, color, unit_price, supplier_id").eq("is_active", true).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["purchase_orders"] });
    void qc.invalidateQueries({ queryKey: ["products"] });
    void qc.invalidateQueries({ queryKey: ["stock_movements"] });
  };

  if (po.isLoading) return <Skeleton className="h-96 w-full" />;
  if (po.error || !po.data)
    return <EmptyState title="Supplier order not found" action={<Button asChild><Link to="/purchase-orders">Back</Link></Button>} />;
  const p = po.data;
  const items = [...(p.items ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const owing = Math.max(0, Number(p.total) - Number(p.amount_paid));
  const editable = canWrite && !["received", "cancelled"].includes(p.status);

  const update = async (patch: { status?: string; amount_paid?: number }, msg = "Supplier order updated") => {
    const { error } = await supabase.from("purchase_orders").update(patch).eq("id", poId);
    if (error) return void toast.error(error.message);
    toast.success(msg);
    refresh();
  };

  const addItem = async (v: Payload) => {
    const prod = products.data?.find((x) => x.id === v.product_id);
    const { error } = await supabase.from("purchase_order_items").insert({
      purchase_order_id: poId,
      product_id: v.product_id || null,
      description: v.description || (prod ? (prod.color ? `${prod.name} – ${prod.color}` : prod.name) : "Item"),
      quantity: v.quantity,
      unit_cost: v.unit_cost,
    });
    if (error) return void toast.error(error.message);
    setAdding(false);
    refresh();
  };

  const removeItem = async (id: string) => {
    const { error } = await supabase.from("purchase_order_items").delete().eq("id", id);
    if (error) return void toast.error(error.message);
    refresh();
  };

  const receive = async () => {
    if (!items.length) return void toast.error("Add items before receiving");
    const { error } = await supabase.rpc("receive_purchase_order", { _po: poId });
    if (error) return void toast.error(error.message);
    toast.success("Delivery received — stock updated");
    refresh();
  };

  return (
    <div className="space-y-6">
      <Link to="/purchase-orders" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3" /> Supplier orders
      </Link>
      <div className="surface flex flex-col gap-4 p-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold">{p.po_number}</h1>
            <StatusBadge value={p.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {p.supplier?.name} · ordered {fmtDate(p.order_date)} · expected {fmtDate(p.expected_date)}
            {p.received_date && ` · received ${fmtDate(p.received_date)}`}
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Select
              value={p.status}
              onValueChange={(v) =>
                v === "received"
                  ? void receive()
                  : void update({ status: v })
              }
            >
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PO_STATUSES.map((o) => (
                  <SelectItem
                    key={o.value}
                    value={o.value}
                    disabled={o.value === "received" && !editable}
                  >
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {p.status === "draft" && (
              <Button variant="outline" onClick={() => void update({ status: "ordered" }, "Marked as ordered")}><Send /> Mark ordered</Button>
            )}
            {editable && <Button onClick={() => void receive()}><PackageCheck /> Receive delivery</Button>}
          </div>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <SectionCard title="Items" actions={editable && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus /> Add item</Button>}>
          {!items.length ? (
            <EmptyState title="No items yet" description="Add fabrics, tracks or materials to order." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Unit cost</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((it) => (
                    <TableRow key={it.id}>
                      <TableCell className="font-medium">{it.description}</TableCell>
                      <TableCell className="tabular text-right">{Number(it.quantity)}</TableCell>
                      <TableCell className="tabular text-right">{money(it.unit_cost)}</TableCell>
                      <TableCell className="tabular text-right font-semibold">{money(it.line_total)}</TableCell>
                      <TableCell className="tabular text-right">{Number(it.received_qty)}</TableCell>
                      <TableCell>
                        {editable && (
                          <Button size="icon" variant="ghost" aria-label="Remove item" className="text-destructive hover:text-destructive" onClick={() => void removeItem(it.id)}><Trash2 /></Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="Payment to supplier" actions={canWrite && <Button size="sm" variant="outline" onClick={() => setPaying(true)}>Update</Button>}>
            <DetailRow label="Order total" value={money(p.total)} />
            <DetailRow label="Paid" value={money(p.amount_paid)} />
            <DetailRow label="Outstanding" value={<span className={owing > 0 ? "text-danger" : "text-success"}>{money(owing)}</span>} />
          </SectionCard>
          <SectionCard title="Supplier">
            <DetailRow label="Contact" value={p.supplier?.contact_person ?? "—"} />
            <DetailRow label="Phone" value={p.supplier?.phone ?? "—"} />
            <DetailRow label="Email" value={p.supplier?.email ?? "—"} />
            <DetailRow label="Lead time" value={`${p.supplier?.lead_time_days ?? "—"} days`} />
          </SectionCard>
          {p.order && (
            <SectionCard title="Customer order">
              <Link to="/orders/$orderId" params={{ orderId: p.order.id }} className="font-semibold text-primary hover:underline">{p.order.order_number}</Link>
            </SectionCard>
          )}
          {p.notes && <SectionCard title="Notes"><p className="whitespace-pre-wrap text-sm text-muted-foreground">{p.notes}</p></SectionCard>}
        </div>
      </div>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>Add item</DialogTitle></DialogHeader>
          {products.isError && (
            <p className="text-sm text-destructive" role="alert">
              Could not load product prices: {products.error.message}
            </p>
          )}
          {products.isLoading ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <RecordForm
              onCancel={() => setAdding(false)}
              onSubmit={addItem}
              onFieldChange={(name, value) => {
                if (name !== "product_id") return;
                const product =
                  typeof value === "string"
                    ? products.data?.find((item) => item.id === value)
                    : undefined;
                return { unit_cost: String(product?.unit_price ?? 0) };
              }}
              submitLabel="Add item"
              fields={[
                {
                  name: "product_id",
                  label: "Product (adds to stock on receipt)",
                  type: "select",
                  options: (products.data ?? []).map((product) => ({
                    value: product.id,
                    label: product.color
                      ? `${product.name} – ${product.color}`
                      : product.name,
                  })),
                  full: true,
                },
                { name: "description", label: "Description (if no product)", type: "text", full: true },
                { name: "quantity", label: "Quantity", type: "number", step: "0.01", min: 0.01, required: true, defaultValue: 1 },
                { name: "unit_cost", label: "Unit cost ($)", type: "number", step: "0.01", min: 0, required: true, defaultValue: 0 },
              ]}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={paying} onOpenChange={setPaying}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Amount paid to supplier</DialogTitle></DialogHeader>
          <RecordForm
            record={p}
            onCancel={() => setPaying(false)}
            onSubmit={async (v) => {
              await update({ amount_paid: v.amount_paid }, "Supplier payment updated");
              setPaying(false);
            }}
            fields={[{ name: "amount_paid", label: "Total paid ($)", type: "number", step: "0.01", min: 0, required: true, full: true }]}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
