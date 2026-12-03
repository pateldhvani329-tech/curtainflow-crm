import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  Factory,
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  Receipt,
  Share2,
  Trash2,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import {
  DELETE_ROLES,
  INSTALL_STATUSES,
  ORDER_FLOW,
  ORDER_STATUSES,
  PRIORITIES,
  PRODUCTION_STAGES,
  TIME_SLOTS,
  WRITE_ROLES,
  humanize,
} from "@/lib/constants";
import { addDaysISO, fmtDate, money } from "@/lib/format";
import { orderEditPayload } from "@/lib/order-management";
import { productionJobCardPdf } from "@/lib/pdf";
import { pageHead } from "@/lib/seo";
import { cn } from "@/lib/utils";
import {
  buildOrderTrackingWhatsApp,
  getOrderTrackingUrl,
} from "@/lib/notifications-workflow";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { StatusBadge } from "@/components/crm/status-badge";
import {
  DetailRow,
  EmptyState,
  SectionCard,
} from "@/components/crm/page-header";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import { ConfirmDelete } from "@/components/crm/confirm-delete";
import { staffDb } from "@/lib/staff-data";

export const Route = createFileRoute("/_app/orders/$orderId")({
  head: () =>
    pageHead(
      "Order",
      "Order progress, status history, production, installation and invoices.",
    ),
  component: OrderDetail,
});

function OrderDetail() {
  const { orderId } = Route.useParams();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [dialog, setDialog] = useState<
    "edit" | "job" | "install" | "delete" | null
  >(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const {
    data: order,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["order", orderId],
    queryFn: async () => {
      const orderSelect = `
          *,
          customer:customers(*),
          quotation:quotations(*),
          production_jobs(*, assignee:staff_members!production_jobs_assigned_staff_id_fkey(*), legacy_assignee:profiles!production_jobs_assigned_to_fkey(*)),
          installations(*, installer:staff_members!installations_installer_staff_id_fkey(*), legacy_installer:profiles!installations_installer_id_fkey(*)),
          invoices(*),
          status_history:order_status_history(*)
        `;
      const initialOrderResult = await staffDb
        .from("orders")
        .select(orderSelect)
        .eq("id", orderId)
        .maybeSingle();

      if (initialOrderResult.error) throw initialOrderResult.error;
      let data = initialOrderResult.data;

      if (!data) {
        const orderByNumber = await staffDb
          .from("orders")
          .select(orderSelect)
          .eq("order_number", orderId)
          .maybeSingle();
        if (orderByNumber.error) throw orderByNumber.error;
        data = orderByNumber.data;
      }

      if (!data) return null;

      const { data: orderItems, error: orderItemsError } = await supabase
        .from("order_items")
        .select("*")
        .eq("order_id", data.id)
        .order("sort_order", { ascending: true });
      if (orderItemsError) throw orderItemsError;

      const historyRows = (data.status_history ?? []) as Database["public"]["Tables"]["order_status_history"]["Row"][];
      const changedByIds = Array.from(
        new Set(
          historyRows
            .map((history) => history.changed_by)
            .filter((id): id is string => !!id),
        ),
      );
      let profilesById = new Map<string, string>();

      if (changedByIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", changedByIds);

        if (profilesError) throw profilesError;
        profilesById = new Map(
          (profiles ?? []).map((profile) => [profile.id, profile.full_name]),
        );
      }

      return {
        ...data,
        order_items: orderItems ?? [],
        status_history: historyRows.map((history) => ({
          ...history,
          changed_by_profile: history.changed_by
            ? { full_name: profilesById.get(history.changed_by) ?? null }
            : null,
        })),
      };
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
    void queryClient.invalidateQueries({ queryKey: ["production-jobs"] });
    void queryClient.invalidateQueries({ queryKey: ["installations"] });
    void queryClient.invalidateQueries({ queryKey: ["installations-list"] });
  };

  
    
const updateStatus = async (newStatus: string) => {
  setStatusBusy(true);

  try {
    const { error } = await supabase
      .from("orders")
      .update({ status: newStatus as any })
      .eq("id", orderId);

    if (error) {
      toast.error(error.message);
      return;
    }

    // Automatically generate production jobs after order confirmation
    if (newStatus === "confirmed") {
      const { data, error: productionError } = await (supabase.rpc as any)(
        "create_order_production_jobs",
        { _order_id: order?.id ?? orderId }
      );

      if (productionError) {
        toast.error(
          `Order confirmed, but production jobs failed: ${productionError.message}`
        );
        refresh();
        return;
      }

      toast.success(
        `Order confirmed. ${Number(data ?? 0)} production jobs created.`
      );
    } else {
      toast.success(`Order marked ${humanize(newStatus)}`);
    }

    refresh();
  } catch (err) {
    toast.error(
      err instanceof Error ? err.message : "Unable to update order status"
    );
  } finally {
    setStatusBusy(false);
  }
};


  const saveOrder = async (payload: Payload) => {
    const clean = orderEditPayload(payload);
    const { error } = await supabase
      .from("orders")
      .update(clean)
      .eq("id", orderId);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success("Order updated");
    setDialog(null);
    refresh();
  };

  const addJob = async (payload: Payload) => {
    const { error } = await staffDb.from("production_jobs").insert({
      order_id: orderId,
      job_type: payload.job_type,
      stage: payload.stage ?? "fabric_ordered",
      priority: payload.priority ?? "normal",
      assigned_staff_id: payload.assigned_staff_id || null,
      assigned_to: payload.assigned_to || null,
      due_date: payload.due_date || null,
      notes: payload.notes || null,
    } as any);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success("Production job added");
    setDialog(null);
    refresh();
  };

  const addInstallation = async (payload: Payload) => {
    if (!order) return;

    const { error } = await staffDb.from("installations").insert({
      order_id: orderId,
      scheduled_date: payload.scheduled_date,
      time_slot: payload.time_slot ?? "morning",
      installer_staff_id: payload.installer_staff_id || null,
      installer_id: payload.installer_id || null,
      status: payload.status ?? "scheduled",
      address: order.customer?.address || null,
      notes: payload.notes || null,
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success("Installation scheduled");
    setDialog(null);
    refresh();
  };

  const createInvoice = async (type: "deposit" | "balance") => {
    const rpcArgs =
      type === "deposit"
        ? { _order_id: orderId, _type: "deposit", _percent: 50 }
        : { _order_id: orderId, _type: "balance" };

    const { data, error } = await (supabase.rpc as any)(
      "create_order_invoice",
      rpcArgs,
    );

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(
      type === "deposit"
        ? "50% Deposit Invoice created!"
        : "Final Balance Invoice created!",
    );
    refresh();

    if (data) {
      navigate({ to: "/invoices/$invoiceId", params: { invoiceId: data } });
    }
  };

  const copyTrackingLink = async () => {
    if (!order?.public_token) return;

    try {
      await navigator.clipboard.writeText(
        getOrderTrackingUrl(order.public_token),
      );
      toast.success("Tracking link copied to clipboard!");
    } catch {
      toast.error("Unable to copy tracking link. Check browser clipboard permissions.");
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        title="Unable to load order details"
        description={error.message}
      />
    );
  }

  if (!order) {
    return <EmptyState title="Order not found" />;
  }

  const flow = ORDER_FLOW;
  const currentIndex = flow.indexOf(order.status as any);
  const invoices = order.invoices ?? [];
  const invoiceTotal = invoices.reduce(
    (sum: number, invoice: any) => sum + Number(invoice.total ?? 0),
    0,
  );
  const canCreateBalanceInvoice =
    invoices.length > 0 && Number(order.total ?? 0) > invoiceTotal;

  return (
    <div className="space-y-6">
      {/* Order heading and actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
            <Link to="/orders">
              <ArrowLeft className="mr-1 size-4" /> All orders
            </Link>
          </Button>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{order.order_number}</h1>
            <StatusBadge value={order.status} />
          </div>

          <p className="mt-1 text-sm text-muted-foreground">
            <Link
              to="/customers/$customerId"
              params={{ customerId: order.customer_id }}
              className="font-medium text-foreground hover:text-primary"
            >
              {order.customer?.full_name}
            </Link>{" "}
            • Ordered {fmtDate(order.order_date)} • Expected {fmtDate(order.expected_date)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {order.public_token && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={copyTrackingLink}
              >
                <Share2 className="mr-1.5 size-3.5" /> Copy Tracking Link
              </Button>

              <Button variant="outline" size="sm" asChild>
                <a
                  href={buildOrderTrackingWhatsApp(
                    order.customer?.full_name || "Customer",
                    order.order_number,
                    order.public_token,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="mr-1.5 size-3.5 text-emerald-600" />
                  WhatsApp Link
                </a>
              </Button>
            </>
          )}

          {can(WRITE_ROLES.orders) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialog("edit")}
            >
              <Pencil className="mr-1.5 size-3.5" /> Edit order
            </Button>
          )}

          {can(WRITE_ROLES.orders) && (
            <Select
              value={order.status}
              onValueChange={updateStatus}
              disabled={statusBusy}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {ORDER_STATUSES.map((status) => (
                  <SelectItem key={status.value} value={status.value}>
                    {status.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {can(DELETE_ROLES) && (
            <Button
              variant="outline"
              size="icon"
              onClick={() => setDialog("delete")}
              aria-label="Delete order"
            >
              <Trash2 className="size-4 text-destructive" />
            </Button>
          )}
        </div>
      </div>

      {/* Order progress */}
      <SectionCard title="Progress">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {flow.map((status, index) => {
            const isDone = currentIndex >= 0 && index < currentIndex;
            const isCurrent = index === currentIndex;

            return (
              <div
                key={status}
                className={cn(
                  "rounded-lg border p-3 text-center text-xs transition-colors",
                  isCurrent && "border-primary bg-primary/10 font-semibold text-primary",
                  isDone && "bg-muted/50 text-muted-foreground",
                  !isCurrent && !isDone && "text-muted-foreground opacity-60",
                )}
              >
                <div className="mb-1 flex justify-center">
                  {isDone ? (
                    <Check className="size-4 text-primary" />
                  ) : (
                    <span className="size-4 rounded-full border text-[10px] leading-4">
                      {index + 1}
                    </span>
                  )}
                </div>
                {humanize(status)}
              </div>
            );
          })}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Ordered items */}
          <SectionCard title="Ordered items">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="pb-2">Room / Item</th>
                    <th className="pb-2">Qty</th>
                    <th className="pb-2">Unit Price</th>
                    <th className="pb-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(order.order_items ?? []).map((item: any) => (
                    <tr key={item.id}>
                      <td className="py-2.5">
                        <div className="font-medium">
                          {item.room || "Item"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {item.description}
                        </div>
                      </td>
                      <td className="py-2.5">{item.quantity}</td>
                      <td className="py-2.5">{money(item.unit_price)}</td>
                      <td className="py-2.5 text-right font-medium">
                        {money(item.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-col items-end space-y-1 text-sm">
              <div className="flex w-48 justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span>{money(order.subtotal)}</span>
              </div>
              <div className="flex w-48 justify-between text-muted-foreground">
                <span>Tax</span>
                <span>{money(order.tax_amount)}</span>
              </div>
              <div className="flex w-48 justify-between border-t pt-1 text-base font-bold">
                <span>Total</span>
                <span>{money(order.total)}</span>
              </div>
            </div>
          </SectionCard>

          {/* Production */}
          <SectionCard
            title="Production"
            actions={
              <div className="flex items-center gap-2">
                {order.production_jobs?.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      productionJobCardPdf({
                        orderNumber: order.order_number,
                        customerName: order.customer?.full_name || "Customer",
                        deliveryDate: order.expected_date,
                        jobs: order.production_jobs,
                      })
                    }
                  >
                    <FileText className="mr-1.5 size-3.5" /> Job Card PDF
                  </Button>
                )}

                {can(WRITE_ROLES.production_jobs) && (
                  <>
                    {(!order.production_jobs || order.production_jobs.length === 0) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          const { data, error } = await (supabase.rpc as any)(
                            "create_order_production_jobs",
                            { _order_id: orderId },
                          );

                          if (error) {
                            toast.error(error.message);
                            return;
                          }

                          toast.success(
                            `Created ${data} production jobs from order items`,
                          );
                          refresh();
                        }}
                      >
                        <Factory className="mr-1.5 size-3.5" /> Generate Jobs
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDialog("job")}
                    >
                      <Plus className="mr-1.5 size-3.5" /> Add job
                    </Button>
                  </>
                )}
              </div>
            }
          >
            {(order.production_jobs ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No production jobs yet.
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {(order.production_jobs ?? []).map((job: any) => (
                  <li
                    key={job.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div>
                      <p className="font-medium">{humanize(job.job_type)}</p>
                      <p className="text-xs text-muted-foreground">
                        Due {fmtDate(job.due_date)} • {job.assignee?.full_name ?? job.legacy_assignee?.full_name ?? "Unassigned"}
                      </p>
                    </div>
                    <StatusBadge value={job.stage} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {/* Installations */}
          <SectionCard
            title="Installations"
            actions={
              can(WRITE_ROLES.installations) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDialog("install")}
                >
                  <Plus className="mr-1.5 size-3.5" /> Schedule installation
                </Button>
              )
            }
          >
            {(order.installations ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No installations scheduled yet.
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {(order.installations ?? []).map((installation: any) => (
                  <li
                    key={installation.id}
                    className="flex items-center justify-between py-2"
                  >
                    <div>
                      <p className="font-medium">
                        {fmtDate(installation.scheduled_date)} ({installation.time_slot || "all day"})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Installer: {installation.installer?.full_name ?? installation.legacy_installer?.full_name ?? "Unassigned"}
                      </p>
                    </div>
                    <StatusBadge value={installation.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        {/* Right-hand order information */}
        <div className="space-y-6">
          <SectionCard
            title="Invoices"
            actions={
              can(WRITE_ROLES.invoices) ? (
                <div className="flex flex-wrap gap-2">
                  {invoices.length === 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void createInvoice("deposit")}
                    >
                      <Receipt className="mr-1.5 size-3.5" /> 50% Deposit Invoice
                    </Button>
                  )}

                  {canCreateBalanceInvoice && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void createInvoice("balance")}
                    >
                      <Receipt className="mr-1.5 size-3.5" /> Balance Invoice
                    </Button>
                  )}
                </div>
              ) : null
            }
          >
            {invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No invoices generated yet.
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {invoices.map((invoice: any) => (
                  <li
                    key={invoice.id}
                    className="flex items-center justify-between py-2"
                  >
                    <div>
                      <Link
                        to="/invoices/$invoiceId"
                        params={{ invoiceId: invoice.id }}
                        className="font-medium hover:underline"
                      >
                        {invoice.invoice_number}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {money(invoice.amount_paid)} paid of {money(invoice.total)}
                      </p>
                    </div>
                    <StatusBadge value={invoice.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Order details">
            <dl className="space-y-3 text-sm">
              <DetailRow
                label="Quotation"
                value={order.quotation ? (
                  <Link
                    to="/quotations/$quoteId"
                    params={{ quoteId: order.quotation.id }}
                    className="text-primary hover:underline"
                  >
                    {order.quotation.quote_number}
                  </Link>
                ) : (
                  "Direct order"
                )}
              />
              <DetailRow label="Order date" value={fmtDate(order.order_date)} />
              <DetailRow label="Expected date" value={fmtDate(order.expected_date)} />
              {order.notes && (
                <DetailRow label="Notes" value={order.notes} />
              )}
            </dl>
          </SectionCard>

          <SectionCard title="Customer">
            <div className="space-y-1 text-sm">
              <p className="font-medium">{order.customer?.full_name}</p>
              <p className="text-muted-foreground">{order.customer?.phone}</p>
              <p className="text-muted-foreground">{order.customer?.email}</p>
              <p className="text-muted-foreground">{order.customer?.address}</p>
            </div>
          </SectionCard>

          <SectionCard title="Status history">
            <div className="space-y-3 text-xs">
              {(order.status_history ?? []).map((history: any) => (
                <div
                  key={history.id}
                  className="flex items-start justify-between border-b pb-2 last:border-0"
                >
                  <div>
                    <span className="font-medium">
                      {humanize(history.status)}
                    </span>
                    <p className="text-muted-foreground">
                      {history.changed_by_profile?.full_name || "System"}
                    </p>
                  </div>
                  <span className="text-muted-foreground">
                    {fmtDate(history.changed_at)}
                  </span>
                </div>
              ))}
            </div>
          </SectionCard>

          <DocumentsPanel scope={{ orderId }} />
        </div>
      </div>

      {/* Edit order dialog */}
      <Dialog
        open={dialog === "edit"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Order</DialogTitle>
          </DialogHeader>
          <RecordForm
            fields={[
              {
                name: "expected_date",
                label: "Expected Delivery Date",
                type: "date",
              },
              { name: "notes", label: "Notes", type: "textarea" },
            ]}
            prefill={{
              expected_date: order.expected_date,
              notes: order.notes ?? "",
            }}
            onSubmit={saveOrder}
            onCancel={() => setDialog(null)}
          />
        </DialogContent>
      </Dialog>

      {/* Add production job dialog */}
      <Dialog
        open={dialog === "job"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Production Job</DialogTitle>
          </DialogHeader>
          <RecordForm
            fields={[
              {
                name: "job_type",
                label: "Job Type",
                type: "select",
                options: [
                  { label: "Curtains", value: "curtains" },
                  { label: "Blinds", value: "blinds" },
                  { label: "Sheers", value: "sheers" },
                  { label: "Alterations", value: "alterations" },
                ],
                required: true,
              },
              {
                name: "stage",
                label: "Stage",
                type: "select",
                options: PRODUCTION_STAGES,
              },
              {
                name: "priority",
                label: "Priority",
                type: "select",
                options: PRIORITIES,
              },
              {
                name: "assigned_staff_id",
                legacyProfileField: "assigned_to",
                label: "Assignee",
                type: "select",
                lookup: "staff",
              },
              { name: "due_date", label: "Due Date", type: "date" },
              { name: "notes", label: "Notes", type: "textarea" },
            ]}
            prefill={{
              job_type: "curtains",
              stage: "fabric_ordered",
              priority: "medium",
              due_date: addDaysISO(14),
            }}
            onSubmit={addJob}
            onCancel={() => setDialog(null)}
          />
        </DialogContent>
      </Dialog>

      {/* Schedule installation dialog */}
      <Dialog
        open={dialog === "install"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Installation</DialogTitle>
          </DialogHeader>
          <RecordForm
            fields={[
              {
                name: "scheduled_date",
                label: "Scheduled Date",
                type: "date",
                required: true,
              },
              {
                name: "time_slot",
                label: "Time Slot",
                type: "select",
                options: TIME_SLOTS,
              },
              {
                name: "installer_staff_id",
                legacyProfileField: "installer_id",
                label: "Installer",
                type: "select",
                lookup: "staff",
              },
              {
                name: "status",
                label: "Status",
                type: "select",
                options: INSTALL_STATUSES,
              },
              { name: "notes", label: "Notes", type: "textarea" },
            ]}
            prefill={{
              scheduled_date: addDaysISO(7),
              time_slot: "morning",
              status: "scheduled",
            }}
            onSubmit={addInstallation}
            onCancel={() => setDialog(null)}
          />
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <ConfirmDelete
        open={dialog === "delete"}
        onOpenChange={(open) => !open && setDialog(null)}
        title="Delete Order"
        description="Are you sure you want to delete this order? This action cannot be undone."
        onConfirm={async () => {
          const { error } = await supabase
            .from("orders")
            .delete()
            .eq("id", orderId);

          if (error) {
            toast.error(error.message);
            return;
          }

          toast.success("Order deleted");
          navigate({ to: "/orders" });
        }}
      />
    </div>
  );
}
