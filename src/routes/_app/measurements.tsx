import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { FileDown, Loader2, MapPin, MessageCircle, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCompanySettings } from "@/lib/lookups";
import { InlineSelect, ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { CONTROL_SIDES, MEASUREMENT_STATUSES, MOUNT_TYPES, WRITE_ROLES, humanize } from "@/lib/constants";
import { daysFromToday, fmtDate } from "@/lib/format";
import { areaSqm } from "@/lib/quote-calc";
import { pageHead } from "@/lib/seo";
import { measurementSheetPdf, type MeasurementPdfItem, type PdfLanguage } from "@/lib/pdf";
import { mapsUrl } from "@/components/crm/customer-panels";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_app/measurements")({
  head: () => pageHead("Measurements", "Schedule site measures and record window sizes, mount type and control side."),
  component: () => <ResourcePage config={config} />,
});

const config: ResourceConfig = {
  table: "measurements",
  select: "*, customer:customers(id, full_name, phone, address, suburb, state, postcode), measurer:staff_members!measurements_measured_staff_id_fkey(full_name), legacy_measurer:profiles!measurements_measured_by_fkey(full_name), enquiry:enquiries(enquiry_number)",
  title: "Measurements",
  description: "Site measures and window dimensions for every job.",
  singular: "Measurement",
  orderBy: { column: "created_at" },
  writeRoles: WRITE_ROLES.measurements,
  search: (r) => `${r.customer?.full_name ?? ""} ${r.room} ${r.window_name ?? ""} ${r.customer?.suburb ?? ""}`,
  filters: [
    { key: "status", label: "Statuses", options: MEASUREMENT_STATUSES },
    { key: "mount_type", label: "Mounts", options: MOUNT_TYPES },
  ],
  columns: [
    {
      key: "room",
      label: "Window",
      render: (r) => (
        <span className="block">
          <span className="block font-semibold">{r.room}</span>
          <span className="text-xs text-muted-foreground">{r.window_name ?? ""}</span>
        </span>
      ),
    },
    {
      key: "customer",
      label: "Customer & Site",
      sort: (r) => r.customer?.full_name ?? "",
      render: (r) => {
        const phone = r.customer?.phone;
        const clean = phone?.replace(/\D/g, "");
        const address = [r.customer?.address, r.customer?.suburb].filter(Boolean).join(", ");
        return (
          <span className="block text-sm">
            <span className="flex items-center gap-1.5">
              {r.customer?.id ? (
                <Link
                  to="/customers/$customerId"
                  params={{ customerId: r.customer.id }}
                  className="font-medium text-foreground hover:text-primary hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  {r.customer.full_name}
                </Link>
              ) : (
                <span className="font-medium text-foreground">{r.customer?.full_name ?? "—"}</span>
              )}
              {phone && (
                <a
                  href={`tel:${phone}`}
                  onClick={(e) => e.stopPropagation()}
                  className="text-muted-foreground hover:text-foreground ml-1"
                  title={`Call ${phone}`}
                >
                  <Phone className="size-3" />
                </a>
              )}
              {clean && (
                <a
                  href={`https://wa.me/${clean}?text=${encodeURIComponent(`Hello ${r.customer?.full_name ?? ""}, this is CurtainFlow regarding your measurement appointment...`)}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-emerald-600 hover:text-emerald-700"
                  title="WhatsApp"
                >
                  <MessageCircle className="size-3" />
                </a>
              )}
            </span>
            {address && (
              <a
                href={mapsUrl([r.customer?.address, r.customer?.suburb, r.customer?.state, r.customer?.postcode])}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground truncate max-w-[200px]"
                title="Open in Google Maps"
              >
                <MapPin className="size-3 shrink-0" />
                <span className="truncate">{address}</span>
              </a>
            )}
          </span>
        );
      },
    },
    {
      key: "size",
      label: "W × D (mm)",
      sort: (r) => r.width_mm * r.drop_mm,
      render: (r) => (
        <span className="tabular">
          {r.width_mm} × {r.drop_mm}
          <span className="ml-1.5 text-xs text-muted-foreground">{areaSqm(r.width_mm, r.drop_mm)} m²</span>
        </span>
      ),
      csv: (r) => `${r.width_mm}x${r.drop_mm}`,
    },
    { key: "mount_type", label: "Mount / control", render: (r) => `${humanize(r.mount_type)} · ${humanize(r.control_side)}` },
    {
      key: "scheduled_date",
      label: "Scheduled",
      sort: (r) => r.scheduled_date ?? "",
      render: (r) => {
        const d = daysFromToday(r.scheduled_date);
        const open = r.status === "scheduled";
        return (
          <span className={open && d !== null && d < 0 ? "font-semibold text-danger" : open && d === 0 ? "font-semibold text-warning" : ""}>
            {fmtDate(r.scheduled_date)}
          </span>
        );
      },
    },
    { key: "measured_staff_id", label: "Measurer", render: (r) => r.measurer?.full_name ?? r.legacy_measurer?.full_name ?? "—" },
    { key: "status", label: "Status", render: (r, ctx) => <InlineSelect value={r.status} options={MEASUREMENT_STATUSES} ctx={ctx} field="status" /> },
    {
      key: "sheet",
      label: "Measure Sheet",
      render: (r) => <MeasureSheetCell row={r} />,
    },
  ],
  fields: [
    { name: "customer_id", label: "Customer", type: "select", lookup: "customers", required: true },
    { name: "enquiry_id", label: "Enquiry", type: "select", lookup: "enquiries" },
    { name: "room", label: "Room", type: "text", required: true, placeholder: "e.g. Living Room" },
    { name: "window_name", label: "Window", type: "text", placeholder: "e.g. Bay window" },
    { name: "width_mm", label: "Width (mm)", type: "number", required: true, min: 1 },
    { name: "drop_mm", label: "Drop (mm)", type: "number", required: true, min: 1 },
    { name: "mount_type", label: "Mount type", type: "select", options: MOUNT_TYPES, required: true, defaultValue: "inside" },
    { name: "control_side", label: "Control side", type: "select", options: CONTROL_SIDES, required: true, defaultValue: "left" },
    { name: "scheduled_date", label: "Scheduled date", type: "date" },
    { name: "status", label: "Status", type: "select", options: MEASUREMENT_STATUSES, required: true, defaultValue: "scheduled" },
    { name: "measured_staff_id", legacyProfileField: "measured_by", label: "Measured by", type: "select", lookup: "staff" },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
};

type MeasurementRow = {
  id: string;
  customer_id: string;
  room: string;
  window_name: string | null;
  width_mm: number;
  drop_mm: number;
  mount_type: string;
  control_side: string;
  scheduled_date: string | null;
  status: string;
  notes: string | null;
  customer: {
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    suburb: string | null;
    state: string | null;
    postcode: string | null;
  } | null;
  measurer: { full_name: string } | null;
};

function MeasureSheetCell({ row }: { row: MeasurementRow }) {
  const settings = useCompanySettings();
  const [busy, setBusy] = useState(false);

  const download = async (lang: PdfLanguage = "en") => {
    setBusy(true);
    try {
      let items: MeasurementPdfItem[] = [
        {
          room: row.room,
          window_name: row.window_name,
          width_mm: Number(row.width_mm),
          drop_mm: Number(row.drop_mm),
          mount_type: row.mount_type,
          control_side: row.control_side,
          notes: row.notes,
        },
      ];

      if (row.customer_id) {
        const { data } = await supabase
          .from("measurements")
          .select("room, window_name, width_mm, drop_mm, mount_type, control_side, notes")
          .eq("customer_id", row.customer_id)
          .neq("status", "cancelled");
        if (data && data.length) {
          items = data.map((d) => ({
            room: d.room,
            window_name: d.window_name,
            width_mm: Number(d.width_mm),
            drop_mm: Number(d.drop_mm),
            mount_type: d.mount_type,
            control_side: d.control_side,
            notes: d.notes,
          }));
        }
      }

      await measurementSheetPdf({
        company: settings.data ?? null,
        customer: row.customer,
        scheduledDate: row.scheduled_date,
        measurerName: row.measurer?.full_name ?? null,
        items,
        lang,
      });
      toast.success(lang === "gu" ? "માપણી પત્રક ડાઉનલોડ થયું" : "Measurement sheet downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error generating PDF");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <Button
        size="sm"
        variant="outline"
        className="h-7 text-xs px-2 gap-1"
        disabled={busy}
        title="Download Measurement Sheet (English)"
        onClick={() => void download("en")}
      >
        {busy ? <Loader2 className="size-3 animate-spin" /> : <FileDown className="size-3" />}
        Sheet
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 text-xs px-1.5 text-muted-foreground hover:text-foreground"
        disabled={busy}
        title="માપણી પત્રક (ગુજરાતી)"
        onClick={() => void download("gu")}
      >
        ગુજ
      </Button>
    </div>
  );
}
