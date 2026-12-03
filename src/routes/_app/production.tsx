import { useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { StatusBadge } from "@/components/crm/status-badge";
import { PRIORITIES, PRODUCTION_STAGES, WRITE_ROLES } from "@/lib/constants";
import { daysFromToday, fmtDate } from "@/lib/format";
import { pageHead } from "@/lib/seo";
import { PRODUCTION_FLOW, getNextStage, getStageLabel, isProductionDelayed } from "@/lib/production";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { AlertTriangle, ArrowRight, CheckCircle2, LayoutGrid, List, PackageMinus, User } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useLookup } from "@/lib/lookups";
import { staffDb } from "@/lib/staff-data";

export const Route = createFileRoute("/_app/production")({
  head: () => pageHead("Production", "Workroom jobs by stage: fabric ordered, cutting, stitching, finishing, quality check and ready for delivery."),
  component: ProductionScreen,
});

function ProductionScreen() {
  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [staffFilter, setStaffFilter] = useState<string>("all");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [stockJob, setStockJob] = useState<any | null>(null);
  const { can } = useAuth();
  const qc = useQueryClient();
  const staffLookup = useLookup("staff");
  const activeStaff = (staffLookup.data ?? []).filter((staff) => staff.isActive);

  const { data: jobs = [] } = useQuery({
    queryKey: ["production_jobs_board"],
    queryFn: async () => {
      const { data, error } = await staffDb
        .from("production_jobs")
        .select("*, order:orders(id, order_number, status, expected_date, customer:customers(full_name)), assignee:staff_members!production_jobs_assigned_staff_id_fkey(id, full_name), legacy_assignee:profiles!production_jobs_assigned_to_fkey(full_name), order_item:order_items(room, description, quantity, width_mm, drop_mm, fullness)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const advanceStage = async (id: string, currentStage: string, orderId: string) => {
    const next = getNextStage(currentStage);
    if (!next) return;

    const { error } = await supabase
      .from("production_jobs")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .update({ stage: next } as any)
      .eq("id", id);

    if (error) {
      toast.error(error.message);
    } else {
      try {
        const [jobsResult, orderResult] = await Promise.all([
          supabase
            .from("production_jobs")
            .select("stage")
            .eq("order_id", orderId),
          supabase
            .from("orders")
            .select("status")
            .eq("id", orderId)
            .maybeSingle(),
        ]);

        if (jobsResult.error) throw jobsResult.error;
        if (orderResult.error) throw orderResult.error;
        if (!orderResult.data) throw new Error("The linked order could not be found");

        const currentOrderStatus = orderResult.data.status;
        const activeOrderStatuses = [
          "confirmed",
          "in_production",
          "ready_for_install",
        ];
        if (activeOrderStatuses.includes(currentOrderStatus)) {
          const allJobsReady =
            (jobsResult.data ?? []).length > 0 &&
            jobsResult.data?.every((job) => job.stage === "ready");
          const nextOrderStatus = allJobsReady
            ? "ready_for_install"
            : "in_production";

          if (currentOrderStatus !== nextOrderStatus) {
            const { error: orderUpdateError } = await supabase
              .from("orders")
              .update({ status: nextOrderStatus })
              .eq("id", orderId);
            if (orderUpdateError) throw orderUpdateError;
          }
        }

        toast.success(`Advanced to ${getStageLabel(next)}`);
      } catch (syncError) {
        toast.error(
          `Production stage updated, but order status could not be synced: ${
            syncError instanceof Error ? syncError.message : "Unknown error"
          }`,
        );
      }

      void qc.invalidateQueries({ queryKey: ["production_jobs_board"] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["order", orderId] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    }
  };

  const deductStock = async (p: Payload) => {
    if (!stockJob) return;
    const raw = Number(p.quantity);
    if (!(raw > 0)) return void toast.error("Enter a positive quantity");
    const refText = [stockJob.order?.order_number, p.roll_no ? `Roll: ${p.roll_no}` : null].filter(Boolean).join(" · ");
    const { error } = await supabase.from("stock_movements").insert({
      product_id: String(p.product_id),
      movement_type: "out",
      quantity: raw,
      reference: refText || stockJob.title,
      notes: p.notes ? String(p.notes) : `Used for production job: ${stockJob.title}`,
    });
    if (error) return void toast.error(error.message);
    toast.success("Stock deducted for production job");
    setStockJob(null);
    void qc.invalidateQueries({ queryKey: ["products"] });
    void qc.invalidateQueries({ queryKey: ["stock_movements"] });
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const visibleJobs = staffFilter === "all" ? jobs : jobs.filter((j: any) => (j.assigned_staff_id ?? j.assigned_to) === staffFilter);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const delayedJobs = jobs.filter((j: any) => isProductionDelayed(j.due_date, j.stage));

  return (
    <div className="space-y-4">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Production Management</h1>
          <p className="text-sm text-muted-foreground">Cutting, stitching, finishing, quality check and delivery readiness.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {viewMode === "kanban" && (
            <Select value={staffFilter} onValueChange={setStaffFilter}>
              <SelectTrigger className="w-44 h-9">
                <SelectValue placeholder="All staff" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All staff</SelectItem>
                {activeStaff.map((staff) => (
                  <SelectItem key={staff.value} value={staff.value}>
                    {staff.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {viewMode === "kanban" && staffLookup.isError && (
            <span className="text-xs text-destructive" role="alert">
              Could not load staff: {staffLookup.error.message}
            </span>
          )}
          <Button
            size="sm"
            variant={viewMode === "kanban" ? "default" : "outline"}
            onClick={() => setViewMode("kanban")}
          >
            <LayoutGrid className="mr-1.5 size-4" /> Board
          </Button>
          <Button
            size="sm"
            variant={viewMode === "table" ? "default" : "outline"}
            onClick={() => setViewMode("table")}
          >
            <List className="mr-1.5 size-4" /> List
          </Button>
        </div>
      </div>

      {delayedJobs.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            <strong>Production Delay Alert:</strong> {delayedJobs.length} active job(s) are past their due date. Please prioritize in the workroom.
          </span>
        </div>
      )}

      {viewMode === "table" ? (
        <ResourcePage config={config} onRowClick={setSelectedJob} />
      ) : (
        <div className="-mx-3 max-w-full overflow-x-auto overscroll-x-contain px-3 pb-4 sm:-mx-4 sm:px-4 md:-mx-8 md:px-8">
        <div className="grid min-w-max grid-flow-col auto-cols-[minmax(230px,1fr)] gap-4">
          {PRODUCTION_FLOW.map((col) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const colJobs = visibleJobs.filter((j: any) => j.stage === col.value);
            return (
              <div key={col.value} className="flex flex-col rounded-lg border bg-muted/40 p-3 min-w-[230px]">
                <div className="flex items-center justify-between pb-3 border-b">
                  <span className="font-semibold text-sm">{col.label}</span>
                  <span className="rounded-full bg-background px-2 py-0.5 text-xs font-medium border">
                    {colJobs.length}
                  </span>
                </div>

                <div className="space-y-3 pt-3 flex-1">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {colJobs.map((job: any) => {
                    const next = getNextStage(job.stage);
                    const delayed = isProductionDelayed(job.due_date, job.stage);
                    return (
                      <Card
                        key={job.id}
                        className={`cursor-pointer shadow-sm ${delayed ? "border-destructive/50" : ""}`}
                        tabIndex={0}
                        aria-label={`View details for ${job.title}`}
                        onClick={() => setSelectedJob(job)}
                        onKeyDown={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            (event.key === "Enter" || event.key === " ")
                          ) {
                            event.preventDefault();
                            setSelectedJob(job);
                          }
                        }}
                      >
                        <CardHeader className="p-3 pb-2">
                          <div className="flex items-start justify-between gap-1">
                            <CardTitle className="text-sm font-medium leading-snug">{job.title}</CardTitle>
                            {delayed && (
                              <span className="shrink-0 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold text-destructive">
                                Late
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {job.order?.order_number} · {job.order?.customer?.full_name}
                          </span>
                        </CardHeader>
                        <CardContent className="p-3 pt-0 space-y-2">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <User className="size-3" /> {job.assignee?.full_name ?? "Unassigned"}
                            </span>
                            {job.due_date && (
                              <span className={delayed ? "font-semibold text-destructive" : ""}>
                                Due {fmtDate(job.due_date)}
                              </span>
                            )}
                          </div>
                          {job.notes && (
                            <p className="text-xs text-muted-foreground line-clamp-2 bg-muted/60 p-1.5 rounded">
                              {job.notes}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-xs">
                            <StatusBadge value={job.priority} />
                            <div className="flex items-center gap-1">
                              {can(WRITE_ROLES.stock) && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-1.5 text-[11px]"
                                  title="Record fabric / track usage from stock"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setStockJob(job);
                                  }}
                                >
                                  <PackageMinus className="size-3.5" />
                                </Button>
                              )}
                              {can(WRITE_ROLES.production_jobs) && next && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-7 text-xs px-2"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void advanceStage(job.id, job.stage, job.order_id);
                                  }}
                                >
                                  {getStageLabel(next)} <ArrowRight className="ml-1 size-3" />
                                </Button>
                              )}
                              {job.stage === "ready" && (
                                <span className="flex items-center text-emerald-600 font-medium">
                                  <CheckCircle2 className="mr-1 size-3.5" /> Ready
                                </span>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                  {colJobs.length === 0 && (
                    <div className="h-24 flex items-center justify-center text-xs text-muted-foreground border-dashed border-2 rounded">
                      No jobs
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        </div>
      )}

      <Sheet open={!!selectedJob} onOpenChange={(open) => !open && setSelectedJob(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{selectedJob?.title ?? "Production job details"}</SheetTitle>
            <SheetDescription>
              {selectedJob?.order?.order_number
                ? `Order ${selectedJob.order.order_number}`
                : "Production job details"}
            </SheetDescription>
          </SheetHeader>
          {selectedJob && (
            <div className="mt-4 space-y-5 px-4 pb-6">
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Order and assignment</h3>
                <div className="divide-y rounded-lg border px-3">
                  <DetailRow label="Order number" value={selectedJob.order?.order_number} />
                  <DetailRow label="Customer" value={selectedJob.order?.customer?.full_name} />
                  <DetailRow label="Job status">
                    <StatusBadge value={selectedJob.stage} />
                  </DetailRow>
                  <DetailRow label="Order status">
                    <StatusBadge value={selectedJob.order?.status} />
                  </DetailRow>
                  <DetailRow label="Assigned staff" value={selectedJob.assignee?.full_name ?? selectedJob.legacy_assignee?.full_name ?? "Unassigned"} />
                  <DetailRow label="Due date" value={fmtDate(selectedJob.due_date)} />
                  <DetailRow label="Start date" value={fmtDate(selectedJob.start_date)} />
                  <DetailRow label="Priority">
                    <StatusBadge value={selectedJob.priority} />
                  </DetailRow>
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Production details</h3>
                <div className="divide-y rounded-lg border px-3">
                  {selectedJob.order_item && (
                    <>
                      <DetailRow label="Room" value={selectedJob.order_item.room} />
                      <DetailRow label="Item" value={selectedJob.order_item.description} />
                      <DetailRow label="Quantity" value={selectedJob.order_item.quantity} />
                      <DetailRow
                        label="Measurements"
                        value={
                          selectedJob.order_item.width_mm && selectedJob.order_item.drop_mm
                            ? `${selectedJob.order_item.width_mm} × ${selectedJob.order_item.drop_mm} mm`
                          : null
                        }
                      />
                      <DetailRow label="Fullness" value={selectedJob.order_item.fullness ? `${selectedJob.order_item.fullness}×` : null} />
                    </>
                  )}
                  <DetailRow label="Job" value={selectedJob.title} />
                  <DetailRow label="Notes" value={selectedJob.notes} />
                </div>
              </section>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={!!stockJob} onOpenChange={(o) => !o && setStockJob(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Stock Usage</DialogTitle>
            <DialogDescription>
              Deduct fabric, tracks, or accessories used for {stockJob?.title} ({stockJob?.order?.order_number}).
            </DialogDescription>
          </DialogHeader>
          <RecordForm
            onCancel={() => setStockJob(null)}
            onSubmit={deductStock}
            submitLabel="Deduct from Stock"
            fields={[
              { name: "product_id", label: "Product / Fabric / Track", type: "select", lookup: "products", required: true, full: true },
              { name: "quantity", label: "Quantity / Metres used", type: "number", step: "0.01", min: 0.01, required: true },
              { name: "roll_no", label: "Roll / Batch # (optional)", type: "text" },
              { name: "notes", label: "Notes", type: "textarea" },
            ]}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

const config: ResourceConfig = {
  table: "production_jobs",
  select: "*, order:orders(order_number, status, expected_date, customer:customers(full_name)), assignee:staff_members!production_jobs_assigned_staff_id_fkey(full_name), legacy_assignee:profiles!production_jobs_assigned_to_fkey(full_name), order_item:order_items(room, description, quantity, width_mm, drop_mm, fullness)",
  title: "Production",
  description: "Workroom jobs and where each one is up to.",
  singular: "Production job",
  orderBy: { column: "due_date", ascending: true },
  writeRoles: WRITE_ROLES.production_jobs,
  search: (r) => `${r.title} ${r.order?.order_number ?? ""} ${r.order?.customer?.full_name ?? ""}`,
  filters: [
    { key: "stage", label: "Stages", options: PRODUCTION_STAGES },
    { key: "priority", label: "Priorities", options: PRIORITIES },
  ],
  columns: [
    { key: "title", label: "Job", render: (r) => <span className="font-semibold">{r.title}</span> },
    {
      key: "order",
      label: "Order",
      sort: (r) => r.order?.order_number ?? "",
      render: (r) => (
        <span className="block">
          <span className="block">{r.order?.order_number}</span>
          <span className="text-xs text-muted-foreground">{r.order?.customer?.full_name}</span>
        </span>
      ),
    },
    { key: "priority", label: "Priority", render: (r) => <StatusBadge value={r.priority} /> },
    { key: "assigned_staff_id", label: "Assigned", render: (r) => r.assignee?.full_name ?? r.legacy_assignee?.full_name ?? "—" },
    {
      key: "due_date",
      label: "Due",
      sort: (r) => r.due_date ?? "9999",
      render: (r) => {
        const d = daysFromToday(r.due_date);
        const late = d !== null && d < 0 && r.stage !== "ready";
        return <span className={late ? "font-semibold text-danger" : ""}>{fmtDate(r.due_date)}{late ? " · late" : ""}</span>;
      },
    },
  ],
  fields: [
    { name: "order_id", label: "Order", type: "select", lookup: "orders", required: true, full: true },
    { name: "title", label: "Job title", type: "text", required: true, full: true },
    { name: "stage", label: "Stage", type: "select", options: PRODUCTION_STAGES, required: true, defaultValue: "fabric_ordered" },
    { name: "priority", label: "Priority", type: "select", options: PRIORITIES, required: true, defaultValue: "medium" },
    { name: "assigned_staff_id", legacyProfileField: "assigned_to", label: "Assigned to", type: "select", lookup: "staff" },
    { name: "start_date", label: "Start date", type: "date" },
    { name: "due_date", label: "Due date", type: "date" },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
};

function DetailRow({
  label,
  value,
  children,
}: {
  label: string;
  value?: string | number | null;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children ?? value ?? "—"}</span>
    </div>
  );
}
