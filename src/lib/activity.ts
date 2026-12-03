import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useActivity(limit = 300) {
  return useQuery({
    queryKey: ["activity", limit],
    queryFn: async () => {
      const [log, staff] = await Promise.all([
        supabase.from("activity_log").select("*").order("created_at", { ascending: false }).limit(limit),
        supabase.from("profiles").select("id, full_name"),
      ]);
      if (log.error) throw log.error;
      const names = new Map((staff.data ?? []).map((p) => [p.id, p.full_name]));
      return (log.data ?? []).map((r) => ({ ...r, actor_name: r.actor ? names.get(r.actor) ?? "Staff" : "System / website" }));
    },
  });
}

export const ENTITY_LABEL: Record<string, string> = {
  customers: "Customer",
  enquiries: "Enquiry",
  measurements: "Measurement",
  quotations: "Quote",
  orders: "Order",
  production_jobs: "Production job",
  installations: "Installation",
  invoices: "Invoice",
  payments: "Payment",
  tasks: "Task",
  purchase_orders: "Supplier order",
};

