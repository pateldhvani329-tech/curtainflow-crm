import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Boxes, Download, SlidersHorizontal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PRODUCT_CATEGORIES, STOCK_MOVEMENT_TYPES, WRITE_ROLES, humanize } from "@/lib/constants";
import { fmtDate, money } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";
import { pageHead } from "@/lib/seo";
import { PageHeader, StatCard, EmptyState } from "@/components/crm/page-header";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_app/inventory")({
  head: () => pageHead("Inventory", "Fabric, product and material stock levels with stock in/out history and low-stock alerts."),
  component: InventoryPage,
});

const qty = (n: number | string) => Number(n).toLocaleString("en-AU", { maximumFractionDigits: 2 });

function InventoryPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [term, setTerm] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [moving, setMoving] = useState<{ productId?: string; type: string } | null>(null);
  const canStock = can(WRITE_ROLES.stock);

  const products = useQuery({
    queryKey: ["products", "inventory"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*, supplier:suppliers(name)").order("name");
      if (error) throw error;
      return data;
    },
  });
  const moves = useQuery({
    queryKey: ["stock_movements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_movements")
        .select("*, product:products(name, color), po:purchase_orders(po_number)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data;
    },
  });

  const list = (products.data ?? []).filter((p) => {
    const matchesSearch = `${p.name} ${p.sku ?? ""} ${p.color ?? ""} ${p.category}`.toLowerCase().includes(term.toLowerCase());
    if (!matchesSearch) return false;
    if (catFilter === "fabric") return p.category === "fabric";
    if (catFilter === "hardware") return p.category === "track" || p.category === "accessory";
    if (catFilter === "blind") return p.category === "blind";
    return true;
  });
  const low = (products.data ?? []).filter((p) => p.is_active && Number(p.reorder_level) > 0 && Number(p.stock_qty) <= Number(p.reorder_level));
  const value = (products.data ?? []).reduce((s, p) => s + Math.max(0, Number(p.stock_qty)) * Number(p.unit_price), 0);

  const record = async (p: Payload) => {
    const raw = Number(p.quantity);
    if (!raw) return void toast.error("Enter a quantity other than 0");
    if (p.movement_type !== "adjust" && raw < 0) return void toast.error("Use a positive quantity for stock in/out");
    const refParts = [p.reference, p.roll_no ? `Roll #${p.roll_no}` : null].filter(Boolean);
    const { error } = await supabase.from("stock_movements").insert({
      product_id: p.product_id,
      movement_type: p.movement_type,
      quantity: raw,
      reference: refParts.length ? refParts.join(" · ") : null,
      notes: p.notes || null,
    });
    if (error) return void toast.error(error.message);
    toast.success("Stock updated");
    setMoving(null);
    void qc.invalidateQueries({ queryKey: ["products"] });
    void qc.invalidateQueries({ queryKey: ["stock_movements"] });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="Stock levels for fabrics, blinds, tracks and accessories."
        actions={
          canStock && (
            <>
              <Button variant="outline" onClick={() => setMoving({ type: "out" })}><ArrowUpFromLine /> Stock out</Button>
              <Button onClick={() => setMoving({ type: "in" })}><ArrowDownToLine /> Stock in</Button>
            </>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Products tracked" value={products.data?.length ?? "—"} icon={<Boxes className="size-5" />} />
        <StatCard label="Low stock" value={low.length} accent={low.length ? "danger" : "success"} icon={<AlertTriangle className="size-5" />} hint="At or below reorder level" />
        <StatCard label="Stock value" value={money(value)} accent="info" hint="Quantity × sell price" />
      </div>

      <Tabs defaultValue="stock">
        <TabsList>
          <TabsTrigger value="stock">Stock levels</TabsTrigger>
          <TabsTrigger value="low">Low stock ({low.length})</TabsTrigger>
          <TabsTrigger value="history">Stock history</TabsTrigger>
        </TabsList>

        {(["stock", "low"] as const).map((tab) => (
          <TabsContent key={tab} value={tab} className="mt-4">
            <div className="surface overflow-hidden">
              {tab === "stock" && (
                <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
                  <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search products, SKU, color…" className="sm:max-w-xs" />
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: "all", label: "All" },
                      { key: "fabric", label: "Fabrics" },
                      { key: "hardware", label: "Tracks & Accessories" },
                      { key: "blind", label: "Blinds" },
                    ].map((c) => (
                      <Button key={c.key} size="sm" variant={catFilter === c.key ? "default" : "outline"} onClick={() => setCatFilter(c.key)}>
                        {c.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {products.isLoading ? (
                <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
              ) : (tab === "stock" ? list : low).length === 0 ? (
                <div className="p-6"><EmptyState title={tab === "low" ? "Nothing is low on stock" : "No products"} /></div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableHead>Product</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead className="text-right">In stock</TableHead>
                        <TableHead className="text-right">Reorder at</TableHead>
                        <TableHead className="w-40" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(tab === "stock" ? list : low).map((p) => {
                        const isLow = Number(p.reorder_level) > 0 && Number(p.stock_qty) <= Number(p.reorder_level);
                        return (
                          <TableRow key={p.id}>
                            <TableCell>
                              <span className="block font-semibold">{p.name}</span>
                              <span className="text-xs text-muted-foreground">{[p.sku, p.color].filter(Boolean).join(" · ")}</span>
                            </TableCell>
                            <TableCell>{PRODUCT_CATEGORIES.find((c) => c.value === p.category)?.label ?? humanize(p.category)}</TableCell>
                            <TableCell>{p.supplier?.name ?? "—"}</TableCell>
                            <TableCell className="tabular text-right font-semibold">
                              <span className={isLow ? "text-danger" : ""}>{qty(p.stock_qty)}</span>
                              {isLow && <Badge variant="destructive" className="ml-2">Low</Badge>}
                            </TableCell>
                            <TableCell className="tabular text-right">{qty(p.reorder_level)}</TableCell>
                            <TableCell className="text-right">
                              {canStock && (
                                <div className="flex justify-end gap-1">
                                  <Button size="icon" variant="ghost" aria-label="Stock in" onClick={() => setMoving({ productId: p.id, type: "in" })}><ArrowDownToLine /></Button>
                                  <Button size="icon" variant="ghost" aria-label="Stock out" onClick={() => setMoving({ productId: p.id, type: "out" })}><ArrowUpFromLine /></Button>
                                  <Button size="icon" variant="ghost" aria-label="Adjust stock" onClick={() => setMoving({ productId: p.id, type: "adjust" })}><SlidersHorizontal /></Button>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </TabsContent>
        ))}

        <TabsContent value="history" className="mt-4">
          <div className="surface overflow-hidden">
            <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium">Stock movement history</p>
                <p className="text-xs text-muted-foreground">
                  Includes supplier receipts, stock in/out entries and production usage.
                </p>
              </div>
              <Button
                variant="outline"
                disabled={!moves.data?.length}
                onClick={() =>
                  downloadCsv("stock-history.csv", [
                    ["Date", "Product", "Type", "Quantity", "Reference", "Notes"],
                    ...(moves.data ?? []).map((m) => [fmtDate(m.created_at), m.product?.name ?? "", m.movement_type, Number(m.quantity), m.reference ?? m.po?.po_number ?? "", m.notes ?? ""]),
                  ])
                }
              >
                <Download /> Export
              </Button>
            </div>
            {moves.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : moves.error ? (
              <div className="flex flex-col items-start gap-3 p-6 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
                <p role="alert">Could not load stock history: {moves.error.message}</p>
                <Button variant="outline" onClick={() => void moves.refetch()}>
                  Retry
                </Button>
              </div>
            ) : !moves.data?.length ? (
              <div className="p-6"><EmptyState title="No stock movements yet" /></div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                      <TableHead>Date</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {moves.data.map((m) => {
                      const signed = m.movement_type === "out" ? -Number(m.quantity) : Number(m.quantity);
                      return (
                        <TableRow key={m.id}>
                          <TableCell>{fmtDate(m.created_at, "d MMM yyyy, h:mm a")}</TableCell>
                          <TableCell>{m.product?.name ?? "—"}</TableCell>
                          <TableCell>{STOCK_MOVEMENT_TYPES.find((t) => t.value === m.movement_type)?.label}</TableCell>
                          <TableCell className={`tabular text-right font-semibold ${signed < 0 ? "text-danger" : "text-success"}`}>
                            {signed > 0 ? "+" : ""}{qty(signed)}
                          </TableCell>
                          <TableCell>{m.reference ?? m.po?.po_number ?? "—"}</TableCell>
                          <TableCell className="max-w-xs truncate">{m.notes ?? ""}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={!!moving} onOpenChange={(o) => !o && setMoving(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Record stock movement</DialogTitle>
            <DialogDescription>For an adjustment, use a negative number to reduce stock (e.g. -2.5).</DialogDescription>
          </DialogHeader>
          {moving && (
            <RecordForm
              key={`${moving.productId}-${moving.type}`}
              onCancel={() => setMoving(null)}
              onSubmit={record}
              submitLabel="Save"
              fields={[
                { name: "product_id", label: "Product", type: "select", lookup: "products", required: true, full: true, defaultValue: moving.productId ?? "" },
                { name: "movement_type", label: "Type", type: "select", options: STOCK_MOVEMENT_TYPES, required: true, defaultValue: moving.type },
                { name: "quantity", label: "Quantity (m, m² or units)", type: "number", step: "0.01", required: true },
                { name: "roll_no", label: "Fabric Roll / Dye Lot # (optional)", type: "text", placeholder: "e.g. ROLL-204 / Lot B" },
                { name: "reference", label: "Reference (Order / PO)", type: "text", placeholder: "e.g. ORD-1003 or delivery docket" },
                { name: "notes", label: "Notes", type: "textarea" },
              ]}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
