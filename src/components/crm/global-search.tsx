import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileText, MessageSquareText, Package, Receipt, Search, ShoppingCart, Truck, Users, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { searchPattern } from "@/lib/global-search";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

type PageItem = { to: string; label: string; icon: LucideIcon };
type Hit = { id: string; title: string; subtitle?: string; to: string; params?: Record<string, string> };
type Group = { label: string; icon: LucideIcon; hits: Hit[] };

async function runSearch(pattern: string): Promise<Group[]> {
  const [customers, enquiries, quotes, orders, invoices, products, suppliers] = await Promise.all([
    supabase
      .from("customers")
      .select("id, full_name, customer_code, phone, email, suburb")
      .or(`full_name.ilike.${pattern},customer_code.ilike.${pattern},phone.ilike.${pattern},email.ilike.${pattern},suburb.ilike.${pattern}`)
      .limit(6),
    supabase
      .from("enquiries")
      .select("id, enquiry_number, product_interest, customer_id, customer:customers(full_name)")
      .or(`enquiry_number.ilike.${pattern},product_interest.ilike.${pattern}`)
      .limit(5),
    supabase.from("quotations").select("id, quote_number, status, customer:customers(full_name)").ilike("quote_number", pattern).limit(5),
    supabase.from("orders").select("id, order_number, status, customer:customers(full_name)").ilike("order_number", pattern).limit(5),
    supabase.from("invoices").select("id, invoice_number, status, customer:customers(full_name)").ilike("invoice_number", pattern).limit(5),
    supabase.from("products").select("id, name, color").or(`name.ilike.${pattern},color.ilike.${pattern}`).limit(5),
    supabase.from("suppliers").select("id, name").ilike("name", pattern).limit(5),
  ]);
  return [
    {
      label: "Customers",
      icon: Users,
      hits: (customers.data ?? []).map((c) => ({
        id: c.id,
        title: c.full_name,
        subtitle: [c.customer_code, c.phone, c.email, c.suburb].filter(Boolean).join(" · "),
        to: "/customers/$customerId",
        params: { customerId: c.id },
      })),
    },
    {
      label: "Enquiries",
      icon: MessageSquareText,
      hits: (enquiries.data ?? []).map((e) => ({
        id: e.id,
        title: `${e.enquiry_number} · ${e.customer?.full_name ?? ""}`,
        subtitle: e.product_interest ?? undefined,
        to: "/customers/$customerId",
        params: { customerId: e.customer_id },
      })),
    },
    {
      label: "Quotations",
      icon: FileText,
      hits: (quotes.data ?? []).map((q) => ({
        id: q.id,
        title: `${q.quote_number} · ${q.customer?.full_name ?? ""}`,
        subtitle: q.status,
        to: "/quotations/$quoteId",
        params: { quoteId: q.id },
      })),
    },
    {
      label: "Orders",
      icon: ShoppingCart,
      hits: (orders.data ?? []).map((o) => ({
        id: o.id,
        title: `${o.order_number} · ${o.customer?.full_name ?? ""}`,
        subtitle: o.status.replace(/_/g, " "),
        to: "/orders/$orderId",
        params: { orderId: o.id },
      })),
    },
    {
      label: "Invoices",
      icon: Receipt,
      hits: (invoices.data ?? []).map((i) => ({
        id: i.id,
        title: `${i.invoice_number} · ${i.customer?.full_name ?? ""}`,
        subtitle: i.status,
        to: "/invoices/$invoiceId",
        params: { invoiceId: i.id },
      })),
    },
    {
      label: "Fabrics & Products",
      icon: Package,
      hits: (products.data ?? []).map((p) => ({ id: p.id, title: p.color ? `${p.name} – ${p.color}` : p.name, to: "/products" })),
    },
    {
      label: "Suppliers",
      icon: Truck,
      hits: (suppliers.data ?? []).map((s) => ({ id: s.id, title: s.name, to: "/suppliers" })),
    },
  ].filter((g) => g.hits.length > 0);
}

export function GlobalSearch({ pages }: { pages: PageItem[] }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(term), 250);
    return () => clearTimeout(t);
  }, [term]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pattern = searchPattern(debounced);
  const results = useQuery({
    queryKey: ["global-search", pattern],
    queryFn: () => runSearch(pattern as string),
    enabled: open && !!pattern,
    staleTime: 15_000,
  });

  const needle = term.trim().toLowerCase();
  const pageHits = needle ? pages.filter((p) => p.label.toLowerCase().includes(needle)) : pages.slice(0, 6);

  const go = (to: string, params?: Record<string, string>) => {
    setOpen(false);
    setTerm("");
    void navigate({ to, params } as never);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 min-w-0 w-full max-w-sm items-center gap-2 rounded-lg border bg-background px-2 text-sm text-muted-foreground transition-colors hover:border-primary/40 sm:px-3"
        aria-label="Search the CRM"
      >
        <Search className="size-4" />
        <span className="min-w-0 flex-1 truncate text-left">Search customers, quotes, orders…</span>
        <kbd className="hidden rounded border bg-muted px-1.5 text-[10px] font-semibold sm:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg overflow-hidden rounded-xl p-0 sm:w-full">
        <DialogTitle className="sr-only">Search the CRM</DialogTitle>
        <Command shouldFilter={false} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]]:px-2 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-2.5">
        <CommandInput value={term} onValueChange={setTerm} placeholder="Name, phone, email, quote or order number…" />
        <CommandList>
          <CommandEmpty>{pattern && results.isFetching ? "Searching…" : "No matches found."}</CommandEmpty>
          {pageHits.length > 0 && (
            <CommandGroup heading="Pages">
              {pageHits.map((p) => (
                <CommandItem key={p.to} value={`page-${p.to}`} onSelect={() => go(p.to)}>
                  <p.icon /> {p.label}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {pattern &&
            (results.data ?? []).map((g) => (
              <CommandGroup key={g.label} heading={g.label}>
                {g.hits.map((h) => (
                  <CommandItem key={`${g.label}-${h.id}`} value={`${g.label}-${h.id}`} onSelect={() => go(h.to, h.params)}>
                    <g.icon />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{h.title}</span>
                      {h.subtitle && <span className="block truncate text-xs capitalize text-muted-foreground">{h.subtitle}</span>}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
        </CommandList>
        </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
