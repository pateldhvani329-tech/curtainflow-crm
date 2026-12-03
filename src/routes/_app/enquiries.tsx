import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Link2, Loader2, MessageCircle, Phone, Ruler } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useCompanySettings } from "@/lib/lookups";
import { CONVERTED_ENQUIRY_STATUS, measurementFromEnquiry, quoteFromEnquiry } from "@/lib/enquiry-convert";
import { todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { InlineSelect, ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { StatusBadge } from "@/components/crm/status-badge";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES, PRIORITIES, WRITE_ROLES, humanize } from "@/lib/constants";
import { daysFromToday, fmtDate } from "@/lib/format";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/enquiries")({
  head: () => pageHead("Enquiries", "Track new leads, follow-ups and enquiry status from first contact to won."),
  component: () => <ResourcePage config={config} />,
});

const config: ResourceConfig = {
  table: "enquiries",
  select: "*, customer:customers(id, full_name, phone, email), assignee:staff_members!enquiries_assigned_staff_id_fkey(full_name), legacy_assignee:profiles!enquiries_assigned_to_fkey(full_name), quotations(id, quote_number), measurements(id, room, scheduled_date, status)",
  title: "Enquiries",
  description: "Leads and follow-ups across every channel.",
  singular: "Enquiry",
  orderBy: { column: "created_at" },
  writeRoles: WRITE_ROLES.enquiries,
  search: (r) => `${r.enquiry_number} ${r.customer?.full_name ?? ""} ${r.product_interest ?? ""} ${r.source}`,
  filters: [
    { key: "status", label: "Statuses", options: ENQUIRY_STATUSES },
    { key: "priority", label: "Priorities", options: PRIORITIES },
    { key: "source", label: "Sources", options: ENQUIRY_SOURCES },
  ],
  columns: [
    {
      key: "enquiry_number",
      label: "Enquiry",
      render: (r) => (
        <span className="block">
          <span className="block font-semibold">{r.enquiry_number}</span>
          {r.customer?.id ? (
            <Link
              to="/customers/$customerId"
              params={{ customerId: r.customer.id }}
              className="text-xs text-primary hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {r.customer.full_name}
            </Link>
          ) : (
            <span className="text-xs text-muted-foreground">{r.customer?.full_name ?? "—"}</span>
          )}
        </span>
      ),
      csv: (r) => `${r.enquiry_number} ${r.customer?.full_name ?? ""}`,
    },
    {
      key: "contact",
      label: "Contact",
      render: (r) => {
        const phone = r.customer?.phone;
        const clean = phone?.replace(/\D/g, "");
        return (
          <span className="flex items-center gap-1.5">
            {phone && (
              <a
                href={`tel:${phone}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex size-6 items-center justify-center rounded bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground"
                title={`Call ${phone}`}
              >
                <Phone className="size-3" />
              </a>
            )}
            {clean && (
              <a
                href={`https://wa.me/${clean}?text=${encodeURIComponent(`Hi ${r.customer?.full_name ?? ""}, regarding your curtain inquiry with CurtainFlow...`)}`}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex size-6 items-center justify-center rounded bg-emerald-50 text-emerald-600 hover:bg-emerald-100 hover:text-emerald-700"
                title="Chat on WhatsApp"
              >
                <MessageCircle className="size-3.5" />
              </a>
            )}
            {!phone && <span className="text-xs text-muted-foreground">—</span>}
          </span>
        );
      },
    },
    { key: "product_interest", label: "Interest", render: (r) => r.product_interest ?? "—" },
    { key: "source", label: "Source", render: (r) => humanize(r.source) },
    { key: "priority", label: "Priority", render: (r) => <StatusBadge value={r.priority} /> },
    {
      key: "follow_up_date",
      label: "Follow up",
      sort: (r) => r.follow_up_date ?? "9999",
      render: (r) => {
        const d = daysFromToday(r.follow_up_date);
        if (d === null) return "—";
        const open = !["won", "lost"].includes(r.status);
        return (
          <span className={open && d < 0 ? "font-semibold text-danger" : open && d === 0 ? "font-semibold text-warning" : ""}>
            {fmtDate(r.follow_up_date)}
          </span>
        );
      },
    },
    { key: "assigned_staff_id", label: "Assigned", sort: (r) => r.assignee?.full_name ?? r.legacy_assignee?.full_name ?? "", render: (r) => r.assignee?.full_name ?? r.legacy_assignee?.full_name ?? "—" },
    { key: "status", label: "Status", render: (r, ctx) => <InlineSelect value={r.status} options={ENQUIRY_STATUSES} ctx={ctx} field="status" /> },
    {
      key: "actions",
      label: "Quote / Measure",
      sort: (r) => r.quotations?.[0]?.quote_number ?? "",
      render: (r) => <QuoteCell row={r} />,
      csv: (r) => r.quotations?.map((q: { quote_number: string }) => q.quote_number).join(" ") ?? "",
    },
  ],
  headerExtras: <CopyQuoteLink />,
  fields: [
    { name: "customer_id", label: "Customer", type: "select", lookup: "customers", required: true, full: true },
    {
  name: "product_interest",
  label: "Product interest",
  type: "select",
  options: [
    { value: "Curtains", label: "Curtains" },
    { value: "Sheer Curtains", label: "Sheer Curtains" },
    { value: "Blackout Curtains", label: "Blackout Curtains" },
    { value: "Dimout Curtains", label: "Dimout Curtains" },
    { value: "Roller Blinds", label: "Roller Blinds" },
    { value: "Roman Blinds", label: "Roman Blinds" },
    { value: "Vertical Blinds", label: "Vertical Blinds" },
    { value: "Venetian Blinds", label: "Venetian Blinds" },
    { value: "Zebra Blinds", label: "Zebra Blinds" },
    { value: "Panel Blinds", label: "Panel Blinds" },
    { value: "Motorised Curtains", label: "Motorised Curtains" },
    { value: "Motorised Blinds", label: "Motorised Blinds" },
    { value: "Outdoor Blinds", label: "Outdoor Blinds" },
    { value: "Curtain Tracks & Rods", label: "Curtain Tracks & Rods" },
    { value: "Curtain Accessories", label: "Curtain Accessories" },
    { value: "Other", label: "Other" },
  ],
  full: true,
},
    { name: "source", label: "Source", type: "select", options: ENQUIRY_SOURCES, required: true, defaultValue: "website" },
    { name: "status", label: "Status", type: "select", options: ENQUIRY_STATUSES, required: true, defaultValue: "new" },
    { name: "priority", label: "Priority", type: "select", options: PRIORITIES, required: true, defaultValue: "medium" },
    { name: "follow_up_date", label: "Follow-up date", type: "date" },
    { name: "assigned_staff_id", legacyProfileField: "assigned_to", label: "Assigned to", type: "select", lookup: "staff" },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
};

function CopyQuoteLink() {
  return (
    <Button
      variant="outline"
      onClick={() => {
        const url = `${window.location.origin}/get-quote`;
        void navigator.clipboard.writeText(url).then(
          () => toast.success("Online quote form link copied", { description: url }),
          () => toast.info(url),
        );
      }}
    >
      <Link2 /> Quote form link
    </Button>
  );
}

type EnquiryRow = {
  id: string;
  customer_id: string;
  product_interest: string | null;
  customer?: { id: string; full_name: string; phone?: string | null; email?: string | null } | null;
  quotations?: { id: string; quote_number: string }[];
  measurements?: { id: string; room: string; scheduled_date: string | null; status: string }[];
};

function QuoteCell({ row }: { row: EnquiryRow }) {
  const { can } = useAuth();
  const settings = useCompanySettings();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busyQuote, setBusyQuote] = useState(false);
  const [busyMeasure, setBusyMeasure] = useState(false);
  const existingQuote = row.quotations?.[0];
  const existingMeasure = row.measurements?.[0];

  const convert = async () => {
    setBusyQuote(true);
    const payload = quoteFromEnquiry(row, todayISO(), settings.data?.quote_validity_days ?? 30);
    const { data, error } = await supabase.from("quotations").insert(payload).select("id, quote_number").single();
    if (error) {
      setBusyQuote(false);
      return void toast.error(error.message);
    }
    const upd = await supabase.from("enquiries").update({ status: CONVERTED_ENQUIRY_STATUS }).eq("id", row.id);
    if (upd.error) toast.error(upd.error.message);
    toast.success(`Quote ${data.quote_number} created`, { description: "Add the windows and products to price it." });
    void qc.invalidateQueries({ queryKey: ["enquiries"] });
    void qc.invalidateQueries({ queryKey: ["quotations"] });
    void navigate({ to: "/quotations/$quoteId", params: { quoteId: data.id } });
  };

  const bookMeasure = async () => {
    setBusyMeasure(true);
    const payload = measurementFromEnquiry(row, todayISO());
    const { error } = await supabase.from("measurements").insert(payload);
    if (error) {
      setBusyMeasure(false);
      return void toast.error(error.message);
    }
    const upd = await supabase.from("enquiries").update({ status: "measure_booked" }).eq("id", row.id);
    if (upd.error) toast.error(upd.error.message);
    toast.success("Measurement booked for today", { description: "Check Measurements module to assign measurer." });
    setBusyMeasure(false);
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["enquiries"] });
    void qc.invalidateQueries({ queryKey: ["measurements"] });
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      {existingQuote ? (
        <Link
          to="/quotations/$quoteId"
          params={{ quoteId: existingQuote.id }}
          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline text-xs"
        >
          <FileText className="size-3" />
          {existingQuote.quote_number}
        </Link>
      ) : can(WRITE_ROLES.quotations) ? (
        <Button size="sm" variant="outline" className="h-7 text-xs px-2 gap-1" disabled={busyQuote} onClick={() => void convert()}>
          {busyQuote ? <Loader2 className="size-3 animate-spin" /> : <FileText className="size-3" />}
          Quote
        </Button>
      ) : null}

      {existingMeasure ? (
        <span className="text-[11px] text-muted-foreground bg-muted/80 px-1.5 py-0.5 rounded">
          📐 {existingMeasure.scheduled_date ? fmtDate(existingMeasure.scheduled_date) : "Booked"}
        </span>
      ) : can(WRITE_ROLES.measurements) && !existingQuote ? (
        <Button size="sm" variant="ghost" className="h-7 text-xs px-2 gap-1 text-muted-foreground hover:text-foreground" disabled={busyMeasure} onClick={() => void bookMeasure()}>
          {busyMeasure ? <Loader2 className="size-3 animate-spin" /> : <Ruler className="size-3" />}
          Measure
        </Button>
      ) : null}
    </div>
  );
}
