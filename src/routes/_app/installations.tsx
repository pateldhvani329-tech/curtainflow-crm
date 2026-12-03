import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, Camera, CheckCircle2, FileDown, MessageCircle, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { TIME_SLOTS, WRITE_ROLES, humanize } from "@/lib/constants";
import { fmtDate, todayISO } from "@/lib/format";
import { canCompleteInstallation, isInstallationOverdue } from "@/lib/installation-workflow";
import { installationRunSheetPdf } from "@/lib/pdf";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/crm/status-badge";
import { SignaturePad } from "@/components/crm/signature-pad";
import { EmptyState } from "@/components/crm/page-header";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { staffDb } from "@/lib/staff-data";

const INSTALL_CHECKLIST_ITEMS = [
  "Brackets & tracks securely mounted",
  "Curtains / blinds hung, steamed & aligned",
  "Cords / chains child-safety tensioned",
  "Hardware & motorization tested",
  "Site cleaned & packaging removed",
];

const INSTALLATION_FIELDS = [
  {
    name: "order_id",
    label: "Order",
    type: "select" as const,
    lookup: "orders" as const,
    required: true,
    full: true,
  },
  {
    name: "scheduled_date",
    label: "Scheduled date",
    type: "date" as const,
    required: true,
    defaultValue: todayISO,
  },
  {
    name: "time_slot",
    label: "Time slot",
    type: "select" as const,
    options: TIME_SLOTS,
    required: true,
    defaultValue: "morning",
  },
  {
    name: "installer_staff_id",
    legacyProfileField: "installer_id",
    label: "Installer",
    type: "select" as const,
    lookup: "staff" as const,
  },
  { name: "address", label: "Installation address", type: "text" as const, full: true },
  { name: "notes", label: "Notes", type: "textarea" as const },
];

type InstallationListRow = Database["public"]["Tables"]["installations"]["Row"] & {
  installer_staff_id: string | null;
  installer: { full_name: string | null } | null;
  legacy_installer: { full_name: string | null } | null;
  completion_notes: string | null;
  order: {
    id: string;
    order_number: string;
    status: string;
    customer: {
      full_name: string;
      phone: string | null;
      address: string | null;
      suburb: string | null;
      state: string | null;
      postcode: string | null;
    } | null;
  } | null;
};

export const Route = createFileRoute("/_app/installations")({
  head: () => pageHead("Installations", "Schedule installers and track every curtain and blind installation."),
  component: InstallationsPage,
});

function InstallationsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<string>("all");
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [completeDialog, setCompleteDialog] = useState<any | null>(null);
  const [notes, setNotes] = useState("");
  const [checklist, setChecklist] = useState<string[]>([...INSTALL_CHECKLIST_ITEMS]);
  const [beforePhoto, setBeforePhoto] = useState<File | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<File | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { data: installations, isLoading, error } = useQuery({
    queryKey: ["installations-list"],
    queryFn: async () => {
      const { data, error } = await staffDb
        .from("installations")
        .select(`
          *,
          order:orders(
            id, order_number, status,
            customer:customers(full_name, phone, address, suburb, state, postcode)
          ),
          installer:staff_members!installations_installer_staff_id_fkey(full_name),
          legacy_installer:profiles!installations_installer_id_fkey(full_name)
        `)
        .order("scheduled_date", { ascending: true });
      if (error) throw error;

      const rows = (data ?? []) as InstallationListRow[];
      const orderIds = Array.from(
        new Set(
          rows
            .map((installation) => installation.order?.id)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      const itemsByOrder = new Map<
        string,
        Database["public"]["Tables"]["order_items"]["Row"][]
      >();

      if (orderIds.length > 0) {
        const { data: orderItems, error: itemsError } = await supabase
          .from("order_items")
          .select("*")
          .in("order_id", orderIds)
          .order("sort_order", { ascending: true });
        if (itemsError) throw itemsError;

        for (const item of orderItems ?? []) {
          const orderItemsForOrder = itemsByOrder.get(item.order_id) ?? [];
          orderItemsForOrder.push(item);
          itemsByOrder.set(item.order_id, orderItemsForOrder);
        }
      }

      return rows.map((installation) => ({
        ...installation,
        order: installation.order
          ? {
              ...installation.order,
              order_items: itemsByOrder.get(installation.order.id) ?? [],
            }
          : null,
      }));
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["installations-list"] });
    void qc.invalidateQueries({ queryKey: ["installations"] });
    void qc.invalidateQueries({ queryKey: ["schedule"] });
    void qc.invalidateQueries({ queryKey: ["dashboard-today-schedule"] });
    void qc.invalidateQueries({ queryKey: ["orders"] });
    void qc.invalidateQueries({ queryKey: ["documents"] });
  };

  const addInstallation = async (payload: Payload) => {
    const orderId = String(payload.order_id ?? "");
    if (!orderId) {
      toast.error("Choose an order before scheduling an installation");
      return;
    }

    try {
      const { error } = await staffDb.from("installations").insert({
        order_id: orderId,
        scheduled_date: String(payload.scheduled_date),
        time_slot: String(payload.time_slot),
        installer_staff_id: payload.installer_staff_id ? String(payload.installer_staff_id) : null,
        installer_id: payload.installer_id ? String(payload.installer_id) : null,
        address: payload.address ? String(payload.address) : null,
        notes: payload.notes ? String(payload.notes) : null,
        status: "scheduled",
      });

      if (error) throw error;

      toast.success("Installation scheduled");
      setAddDialogOpen(false);
      refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not schedule installation",
      );
    }
  };

  const uploadInstallPhoto = async (file: File, label: string, orderId: string) => {
    const ext = file.name.split(".").pop() || "jpg";
    const path = `orders/${orderId}/${label.toLowerCase()}-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from("documents").upload(path, file);
    if (!upErr) {
      await supabase.from("documents").insert({
        order_id: orderId,
        file_name: `${label} Photo - ${file.name}`,
        file_path: path,
        mime_type: file.type || "image/jpeg",
        size_bytes: file.size,
      });
    }
  };

  const handleComplete = async () => {
    if (!completeDialog) return;
    setSubmitting(true);
    try {
      const orderId = completeDialog.order?.id;
      if (orderId) {
        if (beforePhoto) await uploadInstallPhoto(beforePhoto, "Before", orderId);
        if (afterPhoto) await uploadInstallPhoto(afterPhoto, "After", orderId);
      }

      const checklistSummary = checklist.length ? `Checklist Verified:\n${checklist.map((c) => `✓ ${c}`).join("\n")}` : "";
      const fullNotes = [checklistSummary, notes.trim()].filter(Boolean).join("\n\n");

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)("complete_installation", {
        _installation_id: completeDialog.id,
        _notes: fullNotes || null,
        _signature: signature || null,
        _items: JSON.stringify(completeDialog.order?.order_items || []),
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Installation marked complete!");
      setCompleteDialog(null);
      setNotes("");
      setBeforePhoto(null);
      setAfterPhoto(null);
      setSignature(null);
      refresh();
    } finally {
      setSubmitting(false);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sendReminder = (inst: any) => {
    const phone = inst.order?.customer?.phone;
    if (!phone) return void toast.error("Customer phone number is missing");
    const slotLabel = TIME_SLOTS.find((t) => t.value === inst.time_slot)?.label ?? humanize(inst.time_slot);
    const site = inst.address || inst.order?.customer?.address || "your site";
    const msg = `Hello ${inst.order?.customer?.full_name ?? "Customer"}, this is a reminder for your CurtainFlow installation (${inst.order?.order_number}) scheduled on *${fmtDate(inst.scheduled_date, "EEE d MMM yyyy")}* (${slotLabel}) at ${site}. Installer: ${inst.installer?.full_name ?? inst.legacy_installer?.full_name ?? "Our team"}. Please let us know if you need any changes!`;
    window.open(`https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const todaysInstalls = (installations ?? []).filter((i: any) => i.scheduled_date === todayISO() && i.status !== "completed" && i.status !== "cancelled");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtered = (installations ?? []).filter((inst: any) => {
    if (activeTab === "all") return true;
    if (activeTab === "today") return inst.scheduled_date === todayISO();
    if (activeTab === "pending") return inst.status === "scheduled" || inst.status === "in_progress";
    if (activeTab === "completed") return inst.status === "completed";
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Installations & Delivery</h1>
          <p className="text-sm text-muted-foreground">
            Schedule installer assignments, generate run sheets, and record customer sign-off.
          </p>
        </div>
        {can(WRITE_ROLES.installations) && (
          <Button onClick={() => setAddDialogOpen(true)}>
            <Plus className="mr-1.5 size-4" /> Add Installation
          </Button>
        )}
      </div>

      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Installation</DialogTitle>
          </DialogHeader>
          <RecordForm
            fields={INSTALLATION_FIELDS}
            submitLabel="Schedule"
            onSubmit={addInstallation}
            onCancel={() => setAddDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {todaysInstalls.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground">
          <Bell className="size-4 shrink-0 text-primary" />
          <span>
            <strong>Today's Appointments:</strong> You have {todaysInstalls.length} installation(s) scheduled for today. Use the WhatsApp Reminder button to notify customers.
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b pb-3">
        {[
          { key: "all", label: "All Installs" },
          { key: "today", label: "Today's Schedule" },
          { key: "pending", label: "Pending" },
          { key: "completed", label: "Completed" },
        ].map((t) => (
          <Button
            key={t.key}
            size="sm"
            variant={activeTab === t.key ? "default" : "outline"}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      <div className="space-y-4">
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading installations…</p>
        ) : error ? (
          <EmptyState
            title="Unable to load installations"
            description={error instanceof Error ? error.message : "Please try again."}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No installations found"
            description={
              activeTab === "all"
                ? "No installation records exist yet. Use Add Installation to schedule one."
                : "No scheduled installations match the filter."
            }
          />
        ) : (
          <div className="grid gap-4">
            {filtered.map((inst) => {
              const overdue = isInstallationOverdue(inst.scheduled_date, inst.status);
              return (
                <div
                  key={inst.id}
                  className="flex flex-col gap-4 rounded-xl border bg-card p-4 transition-all sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {fmtDate(inst.scheduled_date, "EEE d MMM yyyy")}
                      </span>
                      <span className="text-xs text-muted-foreground">({humanize(inst.time_slot)})</span>
                      <StatusBadge value={inst.status} />
                      {overdue && (
                        <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                          Overdue
                        </span>
                      )}
                    </div>
                    <div className="text-sm">
                      <span className="font-medium text-foreground">{inst.order?.customer?.full_name}</span>
                      {" · "}
                      {inst.order ? (
                        <Link to="/orders/$orderId" params={{ orderId: inst.order.id }} className="text-primary hover:underline">
                          {inst.order.order_number}
                        </Link>
                      ) : (
                        <span>Order unavailable</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Site: {inst.address || inst.order?.customer?.address || "No address specified"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Installer: {inst.installer?.full_name ?? inst.legacy_installer?.full_name ?? "Unassigned"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {inst.order?.customer?.phone && canCompleteInstallation(inst.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-emerald-600 hover:text-emerald-700"
                        onClick={() => sendReminder(inst)}
                        title="Send appointment reminder on WhatsApp"
                      >
                        <MessageCircle className="mr-1.5 size-3.5" /> Remind
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        installationRunSheetPdf({
                          installationId: inst.id,
                          orderNumber: inst.order?.order_number || "ORD",
                          customerName: inst.order?.customer?.full_name || "Customer",
                          customerPhone: inst.order?.customer?.phone ?? null,
                          address: inst.address || inst.order?.customer?.address || null,
                          scheduledDate: inst.scheduled_date,
                          timeSlot: inst.time_slot,
                          installerName: inst.installer?.full_name ?? inst.legacy_installer?.full_name ?? null,
                          notes: inst.notes,
                          items: inst.order?.order_items || [],
                        })
                      }
                    >
                      <FileDown className="mr-1.5 size-3.5" /> Run Sheet PDF
                    </Button>

                    {can(WRITE_ROLES.installations) && canCompleteInstallation(inst.status) && (
                      <Button
                        size="sm"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        onClick={() => {
                          setCompleteDialog(inst);
                          setNotes(inst.completion_notes || "");
                        }}
                      >
                        <CheckCircle2 className="mr-1.5 size-3.5" /> Complete & Sign
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Complete & Sign-off Dialog */}
      <Dialog open={!!completeDialog} onOpenChange={() => setCompleteDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto max-w-lg">
          <DialogHeader>
            <DialogTitle>Complete Installation & Sign-off</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <p className="text-xs text-muted-foreground">Order: {completeDialog?.order?.order_number}</p>
              <p className="text-sm font-medium">{completeDialog?.order?.customer?.full_name}</p>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <label className="text-xs font-semibold block">Installation Checklist</label>
              {INSTALL_CHECKLIST_ITEMS.map((item) => {
                const checked = checklist.includes(item);
                return (
                  <label key={item} className="flex items-center gap-2 text-xs cursor-pointer">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => {
                        setChecklist((prev) => (v ? [...prev, item] : prev.filter((x) => x !== item)));
                      }}
                    />
                    <span>{item}</span>
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 rounded-lg border border-dashed p-3 text-xs cursor-pointer hover:bg-muted/30">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Camera className="size-3.5 text-muted-foreground" /> Before Photo
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="text-[11px] text-muted-foreground"
                  onChange={(e) => setBeforePhoto(e.target.files?.[0] ?? null)}
                />
              </label>
              <label className="flex flex-col gap-1.5 rounded-lg border border-dashed p-3 text-xs cursor-pointer hover:bg-muted/30">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Camera className="size-3.5 text-muted-foreground" /> After Photo
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="text-[11px] text-muted-foreground"
                  onChange={(e) => setAfterPhoto(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Completion Notes / Hardware Used</label>
              <Textarea
                rows={2}
                placeholder="Additional notes or hardware details..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Customer Digital Signature</label>
              <SignaturePad onChange={setSignature} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCompleteDialog(null)}>
                Cancel
              </Button>
              <Button onClick={() => void handleComplete()} disabled={submitting}>
                {submitting ? "Saving..." : "Confirm & Complete"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
