import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileText, ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { DELETE_ROLES, WRITE_ROLES } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { EmptyState, SectionCard } from "@/components/crm/page-header";

type Scope = { customerId?: string; orderId?: string; measurementId?: string };

function fmtSize(b: number | null) {
  if (!b) return "";
  return b > 1_000_000 ? `${(b / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`;
}

/** Upload, list, open and delete files (documents, photos, sketches) attached to a customer, job or measurement. */
export function DocumentsPanel({ scope, title = "Documents & photos" }: { scope: Scope; title?: string }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const key = ["documents", scope.customerId ?? null, scope.orderId ?? null, scope.measurementId ?? null];

  const docs = useQuery({
    queryKey: key,
    queryFn: async () => {
      let q = supabase.from("documents").select("*").order("created_at", { ascending: false });
      if (scope.orderId) q = q.eq("order_id", scope.orderId);
      else if (scope.measurementId) q = q.eq("measurement_id", scope.measurementId);
      else if (scope.customerId) q = q.eq("customer_id", scope.customerId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    for (const file of Array.from(files)) {
      if (file.size > 20_000_000) {
        toast.error(`${file.name} is larger than 20 MB`);
        continue;
      }
      const safe = file.name.replace(/[^\w.-]+/g, "_");
      const path = `${scope.customerId ?? scope.orderId ?? scope.measurementId}/${crypto.randomUUID()}-${safe}`;
      const up = await supabase.storage.from("documents").upload(path, file, { contentType: file.type || undefined });
      if (up.error) {
        toast.error(up.error.message);
        continue;
      }
      const { error } = await supabase.from("documents").insert({
        customer_id: scope.customerId ?? null,
        order_id: scope.orderId ?? null,
        measurement_id: scope.measurementId ?? null,
        file_name: file.name,
        file_path: path,
        mime_type: file.type || null,
        size_bytes: file.size,
      });
      if (error) toast.error(error.message);
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    toast.success("Upload complete");
    void qc.invalidateQueries({ queryKey: ["documents"] });
  };

  const open = async (path: string) => {
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 300);
    if (error) return void toast.error(error.message);
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const remove = async (id: string, path: string) => {
    await supabase.storage.from("documents").remove([path]);
    const { error } = await supabase.from("documents").delete().eq("id", id);
    if (error) return void toast.error(error.message);
    toast.success("File deleted");
    void qc.invalidateQueries({ queryKey: ["documents"] });
  };

  return (
    <SectionCard
      title={title}
      actions={
        can(WRITE_ROLES.documents) && (
          <>
            <input ref={input} type="file" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
            <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <Loader2 className="animate-spin" /> : <Upload />} Upload
            </Button>
          </>
        )
      }
    >
      {!docs.data?.length ? (
        <EmptyState title="No files yet" description="Upload quotes, plans, site photos or sketches." />
      ) : (
        <ul className="divide-y">
          {docs.data.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2.5">
                {d.mime_type?.startsWith("image/") ? <ImageIcon className="size-4 shrink-0 text-primary" /> : <FileText className="size-4 shrink-0 text-primary" />}
                <span className="min-w-0">
                  <span className="block truncate font-medium">{d.file_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {fmtDate(d.created_at)} {fmtSize(d.size_bytes)}
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 gap-1">
                <Button size="icon" variant="ghost" aria-label="Open file" onClick={() => void open(d.file_path)}>
                  <Download />
                </Button>
                {can(DELETE_ROLES) && (
                  <Button size="icon" variant="ghost" aria-label="Delete file" className="text-destructive hover:text-destructive" onClick={() => void remove(d.id, d.file_path)}>
                    <Trash2 />
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
