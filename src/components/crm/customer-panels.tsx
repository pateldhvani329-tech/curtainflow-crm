import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mail, MapPin, MessageCircle, MessageSquare, NotebookPen, Phone, Plus, Trash2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { ADDRESS_LABELS, AU_STATES, DELETE_ROLES, NOTE_KINDS, WRITE_ROLES, humanize } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { EmptyState, SectionCard } from "@/components/crm/page-header";

const KIND_ICON: Record<string, typeof Mail> = { note: NotebookPen, call: Phone, email: Mail, sms: MessageSquare, whatsapp: MessageCircle, meeting: Users };

export const mapsUrl = (parts: (string | null | undefined)[]) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.filter(Boolean).join(", "))}`;

/** Extra job/site/billing addresses for a customer. */
export function AddressesPanel({ customerId }: { customerId: string }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const rows = useQuery({
    queryKey: ["customer_addresses", customerId],
    queryFn: async () => {
      const { data, error } = await supabase.from("customer_addresses").select("*").eq("customer_id", customerId).order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const save = async (p: Payload) => {
    const { error } = await supabase.from("customer_addresses").insert({ ...p, customer_id: customerId });
    if (error) return void toast.error(error.message);
    toast.success("Address added");
    setAdding(false);
    void qc.invalidateQueries({ queryKey: ["customer_addresses", customerId] });
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("customer_addresses").delete().eq("id", id);
    if (error) return void toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["customer_addresses", customerId] });
  };
  return (
    <SectionCard
      title="Addresses"
      description="Job sites, billing and other locations"
      actions={can(WRITE_ROLES.customer_addresses) && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus /> Add</Button>}
    >
      {!rows.data?.length ? (
        <EmptyState title="No extra addresses" />
      ) : (
        <ul className="divide-y">
          {rows.data.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">{humanize(a.label)}</span>
                <a href={mapsUrl([a.address, a.suburb, a.state, a.postcode])} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:text-primary">
                  <MapPin className="size-3.5" /> {[a.address, a.suburb, a.state, a.postcode].filter(Boolean).join(", ")}
                </a>
                {a.notes && <span className="block text-xs text-muted-foreground">{a.notes}</span>}
              </span>
              {can(DELETE_ROLES) && (
                <Button size="icon" variant="ghost" aria-label="Delete address" className="text-destructive hover:text-destructive" onClick={() => void remove(a.id)}>
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>Add address</DialogTitle></DialogHeader>
          <RecordForm
            onCancel={() => setAdding(false)}
            onSubmit={save}
            submitLabel="Add address"
            fields={[
              { name: "label", label: "Type", type: "select", options: ADDRESS_LABELS, required: true, defaultValue: "site" },
              { name: "address", label: "Street address", type: "text", required: true, full: true },
              { name: "suburb", label: "Suburb", type: "text" },
              { name: "state", label: "State", type: "select", options: AU_STATES },
              { name: "postcode", label: "Postcode", type: "text" },
              { name: "notes", label: "Notes (access, parking…)", type: "textarea" },
            ]}
          />
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

/** Notes & communication history (calls, emails, SMS, WhatsApp, meetings). */
export function NotesTimeline({ customerId }: { customerId: string }) {
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const [kind, setKind] = useState("note");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = useQuery({
    queryKey: ["customer_notes", customerId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customer_notes")
        .select("*, author:profiles(full_name)")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const add = async () => {
    if (!body.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("customer_notes").insert({ customer_id: customerId, kind, body: body.trim() });
    setBusy(false);
    if (error) return void toast.error(error.message);
    setBody("");
    void qc.invalidateQueries({ queryKey: ["customer_notes", customerId] });
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("customer_notes").delete().eq("id", id);
    if (error) return void toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["customer_notes", customerId] });
  };
  return (
    <SectionCard title="Notes & communication" description="Log calls, emails, messages and meetings">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={kind} onValueChange={setKind}>
          <SelectTrigger className="sm:w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            {NOTE_KINDS.map((o) => <SelectItem key={o.value} value={o.value}>{o.value === "sms" ? "SMS" : o.value === "whatsapp" ? "WhatsApp" : o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} rows={2} placeholder="What was discussed?" className="flex-1" />
        <Button onClick={() => void add()} disabled={busy || !body.trim()} className="sm:self-start">Add</Button>
      </div>
      <ul className="mt-4 space-y-3">
        {rows.data?.map((n) => {
          const Icon = KIND_ICON[n.kind] ?? NotebookPen;
          return (
            <li key={n.id} className="flex gap-3 text-sm">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><Icon className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{n.kind === "sms" ? "SMS" : n.kind === "whatsapp" ? "WhatsApp" : humanize(n.kind)}</span> · {n.author?.full_name ?? "Staff"} · {fmtDate(n.created_at, "d MMM yyyy, h:mm a")}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap">{n.body}</p>
              </div>
              {(n.created_by === user?.id || can(DELETE_ROLES)) && (
                <Button size="icon" variant="ghost" aria-label="Delete note" className="text-muted-foreground hover:text-destructive" onClick={() => void remove(n.id)}><Trash2 /></Button>
              )}
            </li>
          );
        })}
        {rows.data?.length === 0 && <p className="text-sm text-muted-foreground">No notes yet.</p>}
      </ul>
    </SectionCard>
  );
}
