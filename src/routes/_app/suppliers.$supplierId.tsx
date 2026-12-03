import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate, money } from "@/lib/format";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DetailRow, EmptyState, SectionCard } from "@/components/crm/page-header";
import { StatusBadge } from "@/components/crm/status-badge";

export const Route = createFileRoute("/_app/suppliers/$supplierId")({
  head: () => pageHead("Supplier", "Supplier contact details and purchase order history."),
  component: SupplierDetail,
});

function SupplierDetail() {
  const { supplierId } = Route.useParams();
  const supplier = useQuery({
    queryKey: ["suppliers", supplierId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .eq("id", supplierId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const orders = useQuery({
    queryKey: ["purchase_orders", "supplier", supplierId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("id, po_number, status, order_date, expected_date, received_date, total, amount_paid, items:purchase_order_items(id)")
        .eq("supplier_id", supplierId)
        .order("order_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  if (supplier.isLoading) return <Skeleton className="h-96 w-full" />;
  if (supplier.error || !supplier.data) {
    return (
      <EmptyState
        title="Supplier not found"
        description={supplier.error?.message}
        action={
          <Button asChild>
            <Link to="/suppliers">Back to suppliers</Link>
          </Button>
        }
      />
    );
  }

  const supplierInfo = supplier.data;

  return (
    <div className="space-y-6">
      <Link
        to="/suppliers"
        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3" /> Suppliers
      </Link>

      <div className="surface p-6">
        <h1 className="text-2xl font-bold">{supplierInfo.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {supplierInfo.contact_person ?? "No contact person"}
        </p>
      </div>

      <SectionCard title="Supplier details">
        <DetailRow label="Contact person" value={supplierInfo.contact_person ?? "—"} />
        <DetailRow label="Phone" value={supplierInfo.phone ?? "—"} />
        <DetailRow label="Email" value={supplierInfo.email ?? "—"} />
        <DetailRow label="Address" value={supplierInfo.address ?? "—"} />
        <DetailRow label="Lead time" value={`${supplierInfo.lead_time_days} days`} />
        {supplierInfo.notes && <DetailRow label="Notes" value={supplierInfo.notes} />}
      </SectionCard>

      <SectionCard title="Purchase order history">
        {orders.isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-10" />
            ))}
          </div>
        ) : orders.error ? (
          <p className="text-sm text-destructive" role="alert">
            Could not load purchase order history: {orders.error.message}
          </p>
        ) : !orders.data?.length ? (
          <EmptyState title="No purchase orders for this supplier yet" />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>PO number</TableHead>
                  <TableHead>Order date</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead className="text-right">Items</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.data.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <Link
                        to="/purchase-orders/$poId"
                        params={{ poId: order.id }}
                        className="font-semibold text-primary hover:underline"
                      >
                        {order.po_number}
                      </Link>
                    </TableCell>
                    <TableCell>{fmtDate(order.order_date)}</TableCell>
                    <TableCell>
                      {order.received_date
                        ? `Received ${fmtDate(order.received_date)}`
                        : fmtDate(order.expected_date)}
                    </TableCell>
                    <TableCell className="text-right">{order.items.length}</TableCell>
                    <TableCell className="tabular text-right">{money(order.total)}</TableCell>
                    <TableCell><StatusBadge value={order.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
