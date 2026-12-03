import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Option } from "@/lib/constants";
import { fetchStaffOptions } from "@/lib/staff-data";

export type LookupKind = "customers" | "suppliers" | "staff" | "orders" | "enquiries" | "products" | "product_names";
export type LookupOption = Option & {
  customerId?: string;
  subtotal?: number;
  taxAmount?: number;
  total?: number;
  address?: string;
  profileId?: string | null;
  isActive?: boolean;
};

async function fetchLookup(kind: LookupKind): Promise<LookupOption[]> {
  switch (kind) {
   case "customers": {
  const { data, error } = await supabase
    .from("customers")
    .select("id, full_name, customer_code, created_at")
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data ?? []).map((r) => ({
    value: r.id,
    label: `${r.full_name} (${r.customer_code})`,
  }));
}
    case "suppliers": {
      const { data } = await supabase.from("suppliers").select("id, name").order("name");
      return (data ?? []).map((r) => ({ value: r.id, label: r.name }));
    }
    case "staff": {
  return fetchStaffOptions();
    }
    case "orders": {
      const { data, error } = await supabase
        .from("orders")
        .select("id, order_number, customer_id, subtotal, tax_amount, total, customer:customers(full_name, address, suburb, state, postcode)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r) => ({
        value: r.id,
        label: `${r.order_number} · ${r.customer?.full_name ?? ""}`,
        customerId: r.customer_id,
        subtotal: Number(r.subtotal),
        taxAmount: Number(r.tax_amount),
        total: Number(r.total),
        address: [
          r.customer?.address,
          r.customer?.suburb,
          r.customer?.state,
          r.customer?.postcode,
        ].filter(Boolean).join(", "),
      }));
    }
    case "enquiries": {
      const { data } = await supabase
        .from("enquiries")
        .select("id, enquiry_number, customer:customers(full_name)")
        .order("created_at", { ascending: false });
      return (data ?? []).map((r) => ({
        value: r.id,
        label: `${r.enquiry_number} · ${r.customer?.full_name ?? ""}`,
      }));
    }
    case "products": {
      const { data } = await supabase.from("products").select("id, name, color").eq("is_active", true).order("name");
      return (data ?? []).map((r) => ({ value: r.id, label: r.color ? `${r.name} – ${r.color}` : r.name }));
    }
    case "product_names": {
      const { data, error } = await supabase
        .from("products")
        .select("name")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;

      const names = Array.from(
        new Set(
          (data ?? [])
            .map((product) => product.name.trim())
            .filter(Boolean),
        ),
      );
      return names.map((name) => ({ value: name, label: name }));
    }
  }
}

export function useLookup(kind: LookupKind | undefined) {
  return useQuery({
    queryKey: ["lookup", kind],
    queryFn: () => fetchLookup(kind as LookupKind),
    enabled: !!kind,
    staleTime: 30_000,
  });
}

export function useCompanySettings() {
  return useQuery({
    queryKey: ["company_settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("company_settings").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
