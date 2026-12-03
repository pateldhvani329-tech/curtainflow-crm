import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, FilePlus2, Mail, MapPin, MessageCircle, MessageSquarePlus, Pencil, Phone, Ruler, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { AU_STATES, CONTROL_SIDES, CUSTOMER_TYPES, DELETE_ROLES, ENQUIRY_SOURCES, MOUNT_TYPES, PRIORITIES, WRITE_ROLES, humanize } from "@/lib/constants";
import { addDaysISO, fmtDate, initials, money, todayISO } from "@/lib/format";
import { invoiceState } from "@/lib/invoice";
import { pageHead } from "@/lib/seo";
import { staffDb } from "@/lib/staff-data";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { StatusBadge } from "@/components/crm/status-badge";
import { EmptyState, SectionCard, StatCard } from "@/components/crm/page-header";
import { ConfirmDelete } from "@/components/crm/confirm-delete";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import { AddressesPanel, NotesTimeline, mapsUrl } from "@/components/crm/customer-panels";

export const Route = createFileRoute("/_app/customers/$customerId")({
  head: () => pageHead("Customer", "Customer profile with enquiries, measurements, quotations, orders and invoices."),
  component: CustomerDetail,
});

function HistoryList({
  rows,
  empty,
}: {
  rows: { id: string; title: string; sub: string; amount?: string; status: string; to?: { to: string; params: Record<string, string> } }[];
  empty: string;
}) {
  if (!rows.length) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y">
      {rows.map((r) => {
        const inner = (
          <>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{r.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{r.sub}</span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              {r.amount && <span className="tabular font-semibold">{r.amount}</span>}
              <StatusBadge value={r.status} />
            </span>
          </>
        );
        return (
          <li key={r.id}>
            {r.to ? (
              <Link to={r.to.to} params={r.to.params} className="flex items-center justify-between gap-3 px-1 py-3 text-sm transition-colors hover:bg-muted/60">
                {inner}
              </Link>
            ) : (
              <div className="flex items-center justify-between gap-3 px-1 py-3 text-sm">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CustomerDetail() {
  const { customerId } = Route.useParams();
  const { can } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [newEnquiryOpen, setNewEnquiryOpen] = useState(false);
  const [newMeasureOpen, setNewMeasureOpen] = useState(false);

  const c = useQuery({
    queryKey: ["customers", customerId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("*, enquiries(*), measurements(*), quotations(*), orders(*), invoices(*)")
        .eq("id", customerId)
        .single();
      if (error) throw error;
      return data;
    },
  });

  if (c.isLoading) return <Skeleton className="h-96 w-full" />;
  if (c.error || !c.data)
    return <EmptyState title="Customer not found" action={<Button asChild><Link to="/customers">Back to customers</Link></Button>} />;
  const cu = c.data;
  const byDate = <T extends { created_at: string }>(a: T[]) => [...a].sort((x, y) => y.created_at.localeCompare(x.created_at));
  const lifetime = cu.orders.filter((o) => o.status !== "cancelled").reduce((s, o) => s + Number(o.total), 0);
  const outstanding = cu.invoices.reduce((s, i) => s + Math.max(0, Number(i.total) - Number(i.amount_paid)), 0);
  const paid = cu.invoices.reduce((s, i) => s + Number(i.amount_paid), 0);

  const save = async (p: Payload) => {
    const { error } = await supabase.from("customers").update(p as never).eq("id", customerId);
    if (error) return void toast.error(error.message);
    toast.success("Customer updated");
    setEdit(false);
    void qc.invalidateQueries({ queryKey: ["customers"] });
  };

  const newQuote = async () => {
    const { data, error } = await supabase
      .from("quotations")
      .insert({ customer_id: customerId, issue_date: todayISO(), valid_until: addDaysISO(30) })
      .select("id")
      .single();
    if (error) return void toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["quotations"] });
    void navigate({ to: "/quotations/$quoteId", params: { quoteId: data.id } });
  };

  const remove = async () => {
    const { error } = await supabase.from("customers").delete().eq("id", customerId);
    if (error) return void toast.error(error.message);
    toast.success("Customer deleted");
    void qc.invalidateQueries({ queryKey: ["customers"] });
    void navigate({ to: "/customers" });
  };

  const saveEnquiry = async (p: Payload) => {
    const { error } = await staffDb.from("enquiries").insert({
      customer_id: customerId,
      product_interest: p.product_interest ? String(p.product_interest) : null,
      source: p.source ? String(p.source) : "phone",
      priority: p.priority ? String(p.priority) : "medium",
      follow_up_date: p.follow_up_date ? String(p.follow_up_date) : null,
      assigned_staff_id: p.assigned_staff_id ? String(p.assigned_staff_id) : null,
      assigned_to: p.assigned_to ? String(p.assigned_to) : null,
      notes: p.notes ? String(p.notes) : null,
      status: "new",
    });
    if (error) return void toast.error(error.message);
    toast.success("New enquiry created");
    setNewEnquiryOpen(false);
    void qc.invalidateQueries({ queryKey: ["customers", customerId] });
    void qc.invalidateQueries({ queryKey: ["enquiries"] });
  };

  const saveMeasure = async (p: Payload) => {
    const { error } = await staffDb.from("measurements").insert({
      customer_id: customerId,
      room: String(p.room || "Main Window"),
      window_name: p.window_name ? String(p.window_name) : null,
      width_mm: Number(p.width_mm) || 2000,
      drop_mm: Number(p.drop_mm) || 2400,
      mount_type: p.mount_type ? String(p.mount_type) : "inside",
      control_side: p.control_side ? String(p.control_side) : "left",
      scheduled_date: p.scheduled_date ? String(p.scheduled_date) : todayISO(),
      measured_staff_id: p.measured_staff_id ? String(p.measured_staff_id) : null,
      measured_by: p.measured_by ? String(p.measured_by) : null,
      notes: p.notes ? String(p.notes) : null,
      status: "scheduled",
    });
    if (error) return void toast.error(error.message);
    toast.success("Measurement scheduled");
    setNewMeasureOpen(false);
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["customers", customerId] });
    void qc.invalidateQueries({ queryKey: ["measurements"] });
  };

  return (
    <div className="space-y-6">
      <Link to="/customers" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3" /> Customers
      </Link>
      <div className="surface flex flex-col gap-5 p-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-brand-gradient text-lg font-bold text-primary-foreground">
            {initials(cu.full_name)}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{cu.full_name}</h1>
              <StatusBadge value={cu.customer_type} />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>{cu.customer_code}</span>
              {cu.email && (
                <a href={`mailto:${cu.email}`} className="inline-flex items-center gap-1 hover:text-foreground">
                  <Mail className="size-3.5" /> {cu.email}
                </a>
              )}
              {cu.phone && (
                <>
                  <a href={`tel:${cu.phone}`} className="inline-flex items-center gap-1 hover:text-foreground">
                    <Phone className="size-3.5" /> {cu.phone}
                  </a>
                  {cu.phone.replace(/\D/g, "") && (
                    <a
                      href={`https://wa.me/${cu.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${cu.full_name}, regarding your curtain inquiry with CurtainFlow...`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-600 hover:text-emerald-700 font-medium"
                      title="Chat on WhatsApp"
                    >
                      <MessageCircle className="size-3.5" /> WhatsApp
                    </a>
                  )}
                </>
              )}
              {(cu.address || cu.suburb) && (
                <a href={mapsUrl([cu.address, cu.suburb, cu.state, cu.postcode])} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">
                  <MapPin className="size-3.5" /> {[cu.address, cu.suburb, cu.state, cu.postcode].filter(Boolean).join(", ")}
                </a>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(WRITE_ROLES.enquiries) && (
            <Button variant="outline" onClick={() => setNewEnquiryOpen(true)}>
              <MessageSquarePlus /> New enquiry
            </Button>
          )}
          {can(WRITE_ROLES.measurements) && (
            <Button variant="outline" onClick={() => setNewMeasureOpen(true)}>
              <Ruler /> Book measure
            </Button>
          )}
          {can(WRITE_ROLES.quotations) && (
            <Button onClick={() => void newQuote()}>
              <FilePlus2 /> New quotation
            </Button>
          )}
          {can(WRITE_ROLES.customers) && (
            <Button variant="outline" onClick={() => setEdit(true)}>
              <Pencil /> Edit
            </Button>
          )}
          {can(DELETE_ROLES) && (
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDel(true)}>
              <Trash2 />
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Lifetime value" value={money(lifetime)} hint={`${cu.orders.length} orders`} />
        <StatCard label="Paid to date" value={money(paid)} accent="success" />
        <StatCard label="Outstanding" value={money(outstanding)} accent={outstanding > 0 ? "danger" : "success"} />
        <StatCard label="Customer since" value={fmtDate(cu.created_at, "MMM yyyy")} accent="info" />
      </div>

      {cu.notes && (
        <SectionCard title="Notes">
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{cu.notes}</p>
        </SectionCard>
      )}

      <SectionCard title="Order history">
        <Tabs defaultValue="orders">
          <TabsList className="flex-wrap">
            <TabsTrigger value="orders">Orders ({cu.orders.length})</TabsTrigger>
            <TabsTrigger value="quotes">Quotations ({cu.quotations.length})</TabsTrigger>
            <TabsTrigger value="invoices">Invoices ({cu.invoices.length})</TabsTrigger>
            <TabsTrigger value="enquiries">Enquiries ({cu.enquiries.length})</TabsTrigger>
            <TabsTrigger value="measurements">Measurements ({cu.measurements.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="orders" className="mt-3">
            <HistoryList
              empty="No orders yet"
              rows={byDate(cu.orders).map((o) => ({
                id: o.id,
                title: o.order_number,
                sub: `Ordered ${fmtDate(o.order_date)} · expected ${fmtDate(o.expected_date)}`,
                amount: money(o.total),
                status: o.status,
                to: { to: "/orders/$orderId", params: { orderId: o.id } },
              }))}
            />
          </TabsContent>
          <TabsContent value="quotes" className="mt-3">
            <HistoryList
              empty="No quotations yet"
              rows={byDate(cu.quotations).map((q) => ({
                id: q.id,
                title: q.quote_number,
                sub: `Issued ${fmtDate(q.issue_date)} · valid until ${fmtDate(q.valid_until)}`,
                amount: money(q.total),
                status: q.status,
                to: { to: "/quotations/$quoteId", params: { quoteId: q.id } },
              }))}
            />
          </TabsContent>
          <TabsContent value="invoices" className="mt-3">
            <HistoryList
              empty="No invoices yet"
              rows={byDate(cu.invoices).map((i) => ({
                id: i.id,
                title: i.invoice_number,
                sub: `Due ${fmtDate(i.due_date)} · paid ${money(i.amount_paid)}`,
                amount: money(i.total),
                status: invoiceState(i),
                to: { to: "/invoices/$invoiceId", params: { invoiceId: i.id } },
              }))}
            />
          </TabsContent>
          <TabsContent value="enquiries" className="mt-3">
            <HistoryList
              empty="No enquiries yet"
              rows={byDate(cu.enquiries).map((e) => ({
                id: e.id,
                title: `${e.enquiry_number} · ${e.product_interest ?? "General"}`,
                sub: `${humanize(e.source)} · ${fmtDate(e.created_at)}`,
                status: e.status,
              }))}
            />
          </TabsContent>
          <TabsContent value="measurements" className="mt-3">
            <HistoryList
              empty="No measurements yet"
              rows={byDate(cu.measurements).map((m) => ({
                id: m.id,
                title: `${m.room}${m.window_name ? ` · ${m.window_name}` : ""}`,
                sub: `${m.width_mm} × ${m.drop_mm} mm · ${humanize(m.mount_type)} mount · ${fmtDate(m.scheduled_date)}`,
                status: m.status,
              }))}
            />
          </TabsContent>
        </Tabs>
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <NotesTimeline customerId={customerId} />
        <div className="space-y-6">
          <AddressesPanel customerId={customerId} />
          <DocumentsPanel scope={{ customerId }} />
        </div>
      </div>

      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit customer</DialogTitle>
          </DialogHeader>
          <RecordForm
            record={cu}
            onCancel={() => setEdit(false)}
            onSubmit={save}
            fields={[
              { name: "full_name", label: "Full name / business", type: "text", required: true, full: true },
              { name: "email", label: "Email", type: "email" },
              { name: "phone", label: "Phone", type: "tel" },
              { name: "address", label: "Street address", type: "text", full: true },
              { name: "suburb", label: "Suburb", type: "text" },
              { name: "state", label: "State", type: "select", options: AU_STATES },
              { name: "postcode", label: "Postcode", type: "text" },
              { name: "customer_type", label: "Customer type", type: "select", options: CUSTOMER_TYPES, required: true },
              { name: "notes", label: "Notes", type: "textarea" },
            ]}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={newEnquiryOpen} onOpenChange={setNewEnquiryOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>New enquiry for {cu.full_name}</DialogTitle>
          </DialogHeader>
          <RecordForm
            onCancel={() => setNewEnquiryOpen(false)}
            onSubmit={saveEnquiry}
            submitLabel="Create enquiry"
            fields={[
              { name: "product_interest", label: "Product interest", type: "text", required: true, placeholder: "e.g. Sheer curtains, Motorised tracks", full: true },
              { name: "source", label: "Source", type: "select", options: ENQUIRY_SOURCES, required: true, defaultValue: "phone" },
              { name: "priority", label: "Priority", type: "select", options: PRIORITIES, required: true, defaultValue: "medium" },
              { name: "follow_up_date", label: "Follow-up date", type: "date", defaultValue: () => addDaysISO(2) },
              { name: "assigned_staff_id", legacyProfileField: "assigned_to", label: "Assigned staff", type: "select", lookup: "staff" },
              { name: "notes", label: "Notes", type: "textarea", placeholder: "Customer requirements, preferred fabrics, room details..." },
            ]}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={newMeasureOpen} onOpenChange={setNewMeasureOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Book measurement for {cu.full_name}</DialogTitle>
          </DialogHeader>
          <RecordForm
            onCancel={() => setNewMeasureOpen(false)}
            onSubmit={saveMeasure}
            submitLabel="Schedule measurement"
            fields={[
              { name: "room", label: "Room", type: "text", required: true, placeholder: "e.g. Master Bedroom" },
              { name: "window_name", label: "Window / Location", type: "text", placeholder: "e.g. Bay window / Balcony door" },
              { name: "width_mm", label: "Approx / Est Width (mm)", type: "number", required: true, defaultValue: 2000, min: 1 },
              { name: "drop_mm", label: "Approx / Est Drop (mm)", type: "number", required: true, defaultValue: 2400, min: 1 },
              { name: "mount_type", label: "Mount type", type: "select", options: MOUNT_TYPES, required: true, defaultValue: "inside" },
              { name: "control_side", label: "Control side", type: "select", options: CONTROL_SIDES, required: true, defaultValue: "left" },
              { name: "scheduled_date", label: "Visit date", type: "date", required: true, defaultValue: () => todayISO() },
              { name: "measured_staff_id", legacyProfileField: "measured_by", label: "Measurer", type: "select", lookup: "staff" },
              { name: "notes", label: "Notes (site access, ladder needed)", type: "textarea" },
            ]}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDelete
        open={del}
        onOpenChange={setDel}
        title="Delete this customer?"
        description="This also deletes their enquiries, measurements, quotations, orders and invoices."
        onConfirm={remove}
      />
    </div>
  );
}
