import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CopyPlus, Download, Link2, Loader2, MessageCircle, PenLine, Pencil, Plus, Ruler, Share2, ShoppingCart, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { useCompanySettings } from "@/lib/lookups";
import { DELETE_ROLES, PRICING_METHODS, QUOTE_STATUSES, WRITE_ROLES } from "@/lib/constants";
import { addDaysISO, fmtDate, money, todayISO } from "@/lib/format";
import { lineTotal, quoteTotals } from "@/lib/quote-calc";
import {
  buildCustomerQuoteShareData,
  buildCustomerQuoteUrl,
  buildWhatsAppApprovalUrl,
} from "@/lib/quote-funnel";
import { canConvertQuote, createOrderForAcceptedQuote } from "@/lib/order-management";
import { getActiveCurrency } from "@/lib/currency";
import { quotationPdf, type PdfLanguage } from "@/lib/pdf";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { StatusBadge } from "@/components/crm/status-badge";
import { DetailRow, EmptyState, SectionCard } from "@/components/crm/page-header";
import { ConfirmDelete } from "@/components/crm/confirm-delete";

export const Route = createFileRoute("/_app/quotations/$quoteId")({
  head: () => pageHead("Quotation", "Build a quotation line by line with automatic pricing and download it as PDF."),
  component: QuotationEditor,
});

type Item = Tables<"quotation_items">;
type Product = Tables<"products">;

const emptyLine = {
  product_id: "",
  description: "",
  room: "",
  pricing_method: "sqm",
  width_mm: "",
  drop_mm: "",
  fullness: "1",
  quantity: "1",
  unit_price: "",
};

function QuotationEditor() {
  const { quoteId } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = useAuth();
  const canWrite = can(WRITE_ROLES.quotations);
  const canDelete = can(DELETE_ROLES);
  const settings = useCompanySettings();

  const quote = useQuery({
    queryKey: ["quotations", quoteId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quotations")
        .select("*, customer:customers(*), orders(id, order_number)")
        .eq("id", quoteId)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const items = useQuery({
    queryKey: ["quotations", quoteId, "items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quotation_items")
        .select("*")
        .eq("quotation_id", quoteId)
        .order("sort_order")
        .order("created_at");
      if (error) throw error;
      return data as Item[];
    },
  });
  const products = useQuery({
    queryKey: ["products", "active-full"],
    queryFn: async () => {
      const { data } = await supabase.from("products").select("*").eq("is_active", true).order("name");
      return (data ?? []) as Product[];
    },
  });

  const [line, setLine] = useState(emptyLine);
  const [nativeShareAvailable, setNativeShareAvailable] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [lineOpen, setLineOpen] = useState(false);
  const [savingLine, setSavingLine] = useState(false);
  const [editHeader, setEditHeader] = useState(false);
  const [deleteItem, setDeleteItem] = useState<Item | null>(null);
  const [deleteQuote, setDeleteQuote] = useState(false);
  const [converting, setConverting] = useState(false);
  const [revising, setRevising] = useState(false);
  const [importMeasureOpen, setImportMeasureOpen] = useState(false);
  const [selectedMeasureIds, setSelectedMeasureIds] = useState<string[]>([]);
  const [measureProductId, setMeasureProductId] = useState<string>("");
  const [measurePricingMethod, setMeasurePricingMethod] = useState<string>("sqm");
  const [measureRate, setMeasureRate] = useState<string>("");
  const [measureFullness, setMeasureFullness] = useState<string>("2");
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    setNativeShareAvailable(typeof navigator.share === "function");
  }, []);

  const openImportDialog = () => {
    if (measurements.data?.length && selectedMeasureIds.length === 0) {
      setSelectedMeasureIds(measurements.data.map((m) => m.id));
    }
    if (!measureProductId && products.data?.length) {
      const first = products.data[0];
      if (first) {
        setMeasureProductId(first.id);
        setMeasurePricingMethod(first.pricing_method);
        setMeasureRate(String(first.unit_price ?? 0));
        setMeasureFullness(first.category === "fabric" ? "2" : "1");
      }
    }
    setImportMeasureOpen(true);
  };

  const onSelectImportProduct = (val: string) => {
    setMeasureProductId(val);
    if (val === "none") {
      setMeasurePricingMethod("sqm");
      return;
    }
    const p = products.data?.find((x) => x.id === val);
    if (p) {
      setMeasurePricingMethod(p.pricing_method);
      setMeasureRate(String(p.unit_price ?? 0));
      setMeasureFullness(p.category === "fabric" ? "2" : "1");
    }
  };

  const measurements = useQuery({
    queryKey: ["customer-measurements-for-quote", quote.data?.customer_id],
    enabled: !!quote.data?.customer_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("measurements")
        .select("*")
        .eq("customer_id", quote.data!.customer_id)
        .neq("status", "cancelled")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const syncQuotationTotals = async (targetQuoteId: string, discountPct?: number, taxPct?: number) => {
    const { data: currentItems } = await supabase
      .from("quotation_items")
      .select("id, pricing_method, width_mm, drop_mm, fullness, quantity, unit_price, line_total")
      .eq("quotation_id", targetQuoteId);

    let subtotal = 0;
    for (const it of currentItems ?? []) {
      const computed = lineTotal({
        pricing_method: it.pricing_method,
        width_mm: Number(it.width_mm) || 0,
        drop_mm: Number(it.drop_mm) || 0,
        fullness: Number(it.fullness) || 1,
        quantity: Number(it.quantity) || 0,
        unit_price: Number(it.unit_price) || 0,
      });
      subtotal += computed;
      if (Math.abs(Number(it.line_total) - computed) > 0.009) {
        await supabase.from("quotation_items").update({ line_total: computed }).eq("id", it.id);
      }
    }

    let dPct = discountPct;
    let tPct = taxPct;
    if (dPct === undefined || tPct === undefined) {
      const { data: qRow } = await supabase
        .from("quotations")
        .select("discount_percent, tax_percent")
        .eq("id", targetQuoteId)
        .single();
      dPct = dPct ?? Number(qRow?.discount_percent ?? 0);
      tPct = tPct ?? Number(qRow?.tax_percent ?? 0);
    }

    const totals = quoteTotals(subtotal, dPct, tPct);
    await supabase
      .from("quotations")
      .update({
        subtotal: totals.subtotal,
        discount_amount: totals.discount,
        tax_amount: totals.tax,
        total: totals.total,
      })
      .eq("id", targetQuoteId);
  };

  const importMeasurements = async () => {
    if (!selectedMeasureIds.length) return void toast.error("Select at least one window to import");
    const chosen = measurements.data?.filter((m) => selectedMeasureIds.includes(m.id)) ?? [];
    const prod = measureProductId && measureProductId !== "none" ? products.data?.find((p) => p.id === measureProductId) : undefined;
    const rate = Number(measureRate || prod?.unit_price || 0);
    if (!(rate > 0)) {
      return void toast.error("Please select a product or enter a Rate greater than 0");
    }
    setImporting(true);

    const newItems = chosen.map((m, idx) => {
      const desc = prod
        ? `${prod.name}${prod.color ? ` - ${prod.color}` : ""} (${m.room}${m.window_name ? ` · ${m.window_name}` : ""})`
        : `${m.room}${m.window_name ? ` · ${m.window_name}` : ""}`;
      const pricingMethod = prod?.pricing_method ?? measurePricingMethod ?? "sqm";
      const fullness = pricingMethod === "sqm" ? Number(measureFullness) || (prod?.category === "fabric" ? 2 : 1) : 1;
      const computedLineTotal = lineTotal({
        pricing_method: pricingMethod,
        width_mm: m.width_mm,
        drop_mm: m.drop_mm,
        fullness,
        quantity: 1,
        unit_price: rate,
      });
      return {
        quotation_id: quoteId,
        product_id: prod?.id ?? null,
        description: desc,
        room: m.room,
        pricing_method: pricingMethod,
        width_mm: m.width_mm,
        drop_mm: m.drop_mm,
        fullness,
        quantity: 1,
        unit_price: rate,
        line_total: computedLineTotal,
        sort_order: (items.data?.length ?? 0) + idx + 1,
      };
    });

    const { error } = await supabase.from("quotation_items").insert(newItems);
    if (!error) {
      await syncQuotationTotals(quoteId);
    }
    setImporting(false);
    if (error) return void toast.error(error.message);
    toast.success(`Imported ${newItems.length} window(s) from measurements`);
    setImportMeasureOpen(false);
    setSelectedMeasureIds([]);
    refresh();
  };

const refresh = () => {
  void qc.invalidateQueries({ queryKey: ["quotations"] });
  void qc.invalidateQueries({ queryKey: ["orders"] });        // <-- ઉમેરો
  void qc.invalidateQueries({ queryKey: ["enquiries"] });     // <-- ઉમેરો
  void qc.invalidateQueries({ queryKey: ["notifications"] }); // <-- ઉમેરો
  void qc.invalidateQueries({ queryKey: ["dashboard"] });     // <-- ઉમેરો
};

  const preview = useMemo(
    () =>
      lineTotal({
        pricing_method: line.pricing_method,
        width_mm: Number(line.width_mm) || 0,
        drop_mm: Number(line.drop_mm) || 0,
        fullness: Number(line.fullness) || 0,
        quantity: Number(line.quantity) || 0,
        unit_price: Number(line.unit_price) || 0,
      }),
    [line],
  );

  const openNewLine = () => {
    setEditingItem(null);
    setLine(emptyLine);
    setLineOpen(true);
  };
  const openEditLine = (it: Item) => {
    setEditingItem(it);
    setLine({
      product_id: it.product_id ?? "",
      description: it.description,
      room: it.room ?? "",
      pricing_method: it.pricing_method,
      width_mm: String(it.width_mm),
      drop_mm: String(it.drop_mm),
      fullness: String(it.fullness),
      quantity: String(it.quantity),
      unit_price: String(it.unit_price),
    });
    setLineOpen(true);
  };

  const pickProduct = (id: string) => {
    const p = products.data?.find((x) => x.id === id);
    if (!p) return;
    setLine((l) => ({
      ...l,
      product_id: id,
      description: p.color ? `${p.name} - ${p.color}` : p.name,
      pricing_method: p.pricing_method,
      unit_price: String(p.unit_price),
      fullness: p.category === "fabric" ? "2" : "1",
    }));
  };

  const saveLine = async () => {
    const sqm = line.pricing_method === "sqm";
    if (!line.description.trim()) return void toast.error("Description is required");
    if (!(Number(line.quantity) >= 1)) return void toast.error("Quantity must be at least 1");
    if (!(Number(line.unit_price) >= 0) || line.unit_price === "") return void toast.error("Enter a unit price");
    if (sqm && (!(Number(line.width_mm) > 0) || !(Number(line.drop_mm) > 0)))
      return void toast.error("Width and drop are required for per m² pricing");
    if (sqm && !(Number(line.fullness) > 0)) return void toast.error("Fullness must be greater than 0");
    const computedLineTotal = lineTotal({
      pricing_method: line.pricing_method,
      width_mm: sqm ? Math.round(Number(line.width_mm)) : 0,
      drop_mm: sqm ? Math.round(Number(line.drop_mm)) : 0,
      fullness: sqm ? Number(line.fullness) : 1,
      quantity: Math.round(Number(line.quantity)),
      unit_price: Number(line.unit_price),
    });
    const payload = {
      quotation_id: quoteId,
      product_id: line.product_id || null,
      description: line.description.trim(),
      room: line.room.trim() || null,
      pricing_method: line.pricing_method,
      width_mm: sqm ? Math.round(Number(line.width_mm)) : 0,
      drop_mm: sqm ? Math.round(Number(line.drop_mm)) : 0,
      fullness: sqm ? Number(line.fullness) : 1,
      quantity: Math.round(Number(line.quantity)),
      unit_price: Number(line.unit_price),
      line_total: computedLineTotal,
      sort_order: editingItem?.sort_order ?? (items.data?.length ?? 0) + 1,
    };
    setSavingLine(true);
    const { error } = editingItem
      ? await supabase.from("quotation_items").update(payload).eq("id", editingItem.id)
      : await supabase.from("quotation_items").insert(payload);
    if (!error) {
      await syncQuotationTotals(quoteId);
    }
    setSavingLine(false);
    if (error) return void toast.error(error.message);
    toast.success(editingItem ? "Line updated" : "Line added");
    setLineOpen(false);
    refresh();
  };

  const removeItem = async () => {
    if (!deleteItem) return;
    const { error } = await supabase.from("quotation_items").delete().eq("id", deleteItem.id);
    setDeleteItem(null);
    if (error) return void toast.error(error.message);
    await syncQuotationTotals(quoteId);
    toast.success("Line removed");
    refresh();
  };

  const saveHeader = async (payload: Payload) => {
    const { error } = await supabase.from("quotations").update(payload as never).eq("id", quoteId);
    if (error) return void toast.error(error.message);
    await syncQuotationTotals(
      quoteId,
      payload.discount_percent !== undefined ? Number(payload.discount_percent) : undefined,
      payload.tax_percent !== undefined ? Number(payload.tax_percent) : undefined,
    );
    toast.success("Quotation updated");
    setEditHeader(false);
    refresh();
  };

  const autoCreatedRef = useRef(false);
  useEffect(() => {
    const q = quote.data;
    if (!q || q.status !== "accepted" || (q.orders && q.orders.length > 0) || autoCreatedRef.current) return;
    autoCreatedRef.current = true;
    void createOrderForAcceptedQuote(q.id).then((res) => {
      if (res.created) {
        toast.success("Approved quotation automatically converted to an order");
        refresh();
      }
    });
  }, [quote.data]);

  const setStatus = async (status: string) => {
    const { error } = await supabase.from("quotations").update({ status }).eq("id", quoteId);
    if (error) return void toast.error(error.message);
    if (status === "accepted") {
      const res = await createOrderForAcceptedQuote(quoteId);
      if (res.created) {
        toast.success("Quotation accepted & Order automatically created!");
      } else {
        toast.success("Status updated");
      }
    } else {
      toast.success("Status updated");
    }
    refresh();
  };

  const convert = async () => {
    const q = quote.data;
    if (!q) return;
    if (!items.data?.length) return void toast.error("Add at least one line before converting");
    if (!canConvertQuote(q.status, q.valid_until, todayISO())) {
      return void toast.error("Revise this declined or expired quotation before converting");
    }

    setConverting(true);
    const res = await createOrderForAcceptedQuote(q.id);
    setConverting(false);

    if (res.error || !res.orderId) return void toast.error(res.error ?? "Could not create order");

    toast.success(res.created ? "Order created" : "Opening existing order");
    void qc.invalidateQueries();
    void navigate({ to: "/orders/$orderId", params: { orderId: res.orderId } });
  };


  const getCustomerQuoteUrl = (q: NonNullable<typeof quote.data>) => {
    const url = buildCustomerQuoteUrl(window.location.origin, q.public_token);
    if (!url) {
      toast.error("Open the CRM from its deployed website to share a public quotation link.");
      return null;
    }
    return url;
  };

  const markQuoteSentAfterShare = async (q: NonNullable<typeof quote.data>) => {
    if (q.status === "draft") await setStatus("sent");
  };

  const copyCustomerLink = async () => {
    const q = quote.data;
    if (!q) return;
    if (!items.data?.length) return void toast.error("Add at least one line before sharing the quote");
    const url = getCustomerQuoteUrl(q);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Quotation link copied", { description: "Send it to the customer by email, SMS or WhatsApp." });
    } catch {
      toast.error("Could not copy the quotation link. Copy this URL manually.", { description: url });
      return;
    }
    await markQuoteSentAfterShare(q);
  };

  const shareCustomerQuote = async () => {
    const q = quote.data;
    if (!q) return;
    if (!items.data?.length) return void toast.error("Add at least one line before sharing the quote");
    const url = getCustomerQuoteUrl(q);
    if (!url) return;

    if (!nativeShareAvailable || typeof navigator.share !== "function") {
      await copyCustomerLink();
      return;
    }

    try {
      await navigator.share(buildCustomerQuoteShareData(q.quote_number, url));
      await markQuoteSentAfterShare(q);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Could not share the quotation.");
    }
  };

  const newRevision = async () => {
    const q = quote.data;
    if (!q) return;
    setRevising(true);
    const validity = settings.data?.quote_validity_days ?? 30;
    const { data: created, error } = await supabase
      .from("quotations")
      .insert({
        customer_id: q.customer_id,
        enquiry_id: q.enquiry_id,
        status: "draft",
        issue_date: todayISO(),
        valid_until: addDaysISO(validity),
        discount_percent: Number(q.discount_percent),
        tax_percent: Number(q.tax_percent),
        notes: q.notes,
        revision: (q.revision ?? 1) + 1,
        parent_quote_id: q.parent_quote_id ?? q.id,
      })
      .select("id")
      .single();
    if (error || !created) {
      setRevising(false);
      return void toast.error(error?.message ?? "Could not create revision");
    }
    if (items.data?.length) {
      const { error: itemErr } = await supabase.from("quotation_items").insert(
        items.data.map((it) => ({
          quotation_id: created.id,
          product_id: it.product_id,
          description: it.description,
          room: it.room,
          pricing_method: it.pricing_method,
          width_mm: it.width_mm,
          drop_mm: it.drop_mm,
          fullness: Number(it.fullness),
          quantity: it.quantity,
          unit_price: Number(it.unit_price),
          line_total: lineTotal({
            pricing_method: it.pricing_method,
            width_mm: Number(it.width_mm) || 0,
            drop_mm: Number(it.drop_mm) || 0,
            fullness: Number(it.fullness) || 1,
            quantity: Number(it.quantity) || 0,
            unit_price: Number(it.unit_price) || 0,
          }),
          sort_order: it.sort_order,
        })),
      );
      if (itemErr) toast.error(itemErr.message);
      else await syncQuotationTotals(created.id, Number(q.discount_percent), Number(q.tax_percent));
    }
    setRevising(false);
    toast.success(`Revision ${(q.revision ?? 1) + 1} created`);
    void qc.invalidateQueries({ queryKey: ["quotations"] });
    void navigate({ to: "/quotations/$quoteId", params: { quoteId: created.id } });
  };

  const removeQuote = async () => {
    const { error } = await supabase.from("quotations").delete().eq("id", quoteId);
    if (error) return void toast.error(error.message);
    toast.success("Quotation deleted");
    void qc.invalidateQueries({ queryKey: ["quotations"] });
    void navigate({ to: "/quotations" });
  };

  const downloadPdf = async (lang: PdfLanguage = "en") => {
    if (!quote.data) return;
    await quotationPdf({
      company: settings.data ?? null,
      customer: quote.data.customer,
      quote: {
        ...quote.data,
        subtotal: displaySubtotal,
        discount_percent: Number(quote.data.discount_percent),
        discount_amount: displayDiscount,
        tax_percent: Number(quote.data.tax_percent),
        tax_amount: displayTax,
        total: displayTotal,
      },
      approval: quote.data.approved_at
        ? { name: quote.data.approved_name ?? "", date: quote.data.approved_at, signature: quote.data.signature }
        : null,
      items: displayItems.map((i) => ({
        ...i,
        fullness: Number(i.fullness),
        unit_price: Number(i.unit_price),
        line_total: i.display_line_total,
      })),
      lang,
      currency: getActiveCurrency(),
    });
  };

  if (quote.isLoading) return <Skeleton className="h-96 w-full" />;
  if (quote.error || !quote.data)
    return <EmptyState title="Quotation not found" action={<Button asChild><Link to="/quotations">Back to quotations</Link></Button>} />;

  const q = quote.data;
  const existingOrder = q.orders?.[0];

  const displayItems = (items.data ?? []).map((it) => {
    const calc = lineTotal({
      pricing_method: it.pricing_method,
      width_mm: Number(it.width_mm) || 0,
      drop_mm: Number(it.drop_mm) || 0,
      fullness: Number(it.fullness) || 1,
      quantity: Number(it.quantity) || 0,
      unit_price: Number(it.unit_price) || 0,
    });
    return {
      ...it,
      display_line_total: Number(it.line_total) > 0 ? Number(it.line_total) : calc,
    };
  });
  const itemsSum = displayItems.reduce((sum, it) => sum + it.display_line_total, 0);
  const calcTotals = quoteTotals(itemsSum, Number(q.discount_percent ?? 0), Number(q.tax_percent ?? 0));
  const displaySubtotal = Number(q.subtotal) > 0 ? Number(q.subtotal) : calcTotals.subtotal;
  const displayDiscount = Number(q.subtotal) > 0 ? Number(q.discount_amount) : calcTotals.discount;
  const displayTax = Number(q.subtotal) > 0 ? Number(q.tax_amount) : calcTotals.tax;
  const displayTotal = Number(q.total) > 0 ? Number(q.total) : calcTotals.total;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Link to="/quotations" className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3" /> Quotations
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{q.quote_number}</h1>
            <StatusBadge value={q.status} />
            {q.revision > 1 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">Revision {q.revision}</span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            For{" "}
            <Link to="/customers/$customerId" params={{ customerId: q.customer_id }} className="font-medium text-foreground hover:text-primary">
              {q.customer?.full_name}
            </Link>{" "}
            · issued {fmtDate(q.issue_date)} · valid until {fmtDate(q.valid_until)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <Select value={q.status} onValueChange={(v) => void setStatus(v)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUOTE_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" onClick={() => void downloadPdf("en")} title="Download Letterhead PDF (English)">
            <Download /> PDF
          </Button>
          {canWrite && !["accepted", "declined"].includes(q.status) && (
            <>
              {q.customer?.phone && (
                <Button
                  variant="outline"
                  className="gap-1.5 text-emerald-600 hover:text-emerald-700"
                  onClick={() => {
                    const url = getCustomerQuoteUrl(q);
                    if (!url) return;
                    const text = `Hello ${q.customer?.full_name}, here is your quotation ${q.quote_number} for ${money(displayTotal)}: ${url}\nYou can view, approve and sign it online. Thank you!`;
                    const shareUrl = buildWhatsAppApprovalUrl(q.customer.phone ?? "", text);
                    if (!shareUrl) {
                      toast.error(
                        "Customer needs a valid 10-digit phone number to share on WhatsApp",
                      );
                      return;
                    }
                    window.open(shareUrl, "_blank", "noopener,noreferrer");
                  }}
                  title="Share quotation via WhatsApp"
                >
                  <MessageCircle className="size-4" /> WhatsApp
                </Button>
              )}
              {nativeShareAvailable ? (
                <Button variant="outline" onClick={() => void shareCustomerQuote()}>
                  <Share2 /> Share
                </Button>
              ) : (
                <Button variant="outline" onClick={() => void copyCustomerLink()}>
                  <Link2 /> Copy Link
                </Button>
              )}
            </>
          )}
          {canWrite && (
            <Button variant="outline" onClick={() => void newRevision()} disabled={revising}>
              {revising ? <Loader2 className="animate-spin" /> : <CopyPlus />} New revision
            </Button>
          )}
          {existingOrder ? (
            <Button variant="secondary" asChild>
              <Link to="/orders/$orderId" params={{ orderId: existingOrder.id }}>
                <ShoppingCart /> {existingOrder.order_number}
              </Link>
            </Button>
          ) : (
            canWrite && (
               <Button 
                onClick={() => void convert()} 
                disabled={converting || !items.data?.length || !canConvertQuote(q.status, q.valid_until, todayISO())}
                >
                {converting ? <Loader2 className="animate-spin" /> : <ShoppingCart />} Convert to order
                </Button>
              )
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <SectionCard
          title="Quote lines"
          description="Per m² lines are priced as width × drop × fullness × rate × quantity."
          actions={
            canWrite && (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={openImportDialog}>
                  <Ruler className="size-3.5" /> Import measurements
                </Button>
                <Button size="sm" onClick={openNewLine}>
                  <Plus /> Add line
                </Button>
              </div>
            )
          }
        >
          {items.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : !items.data?.length ? (
            <EmptyState
              title="No lines yet"
              description={
                measurements.data?.length
                  ? `${q.customer?.full_name ?? "This customer"} has ${measurements.data.length} recorded measurement(s). Import them to automatically calculate the quote total.`
                  : "Add fabrics, blinds, tracks and labour to build this quote."
              }
              action={
                canWrite && measurements.data?.length ? (
                  <Button size="sm" onClick={openImportDialog}>
                    <Ruler className="size-4" /> Import {measurements.data.length} measurement(s)
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="pl-5">Item</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead className="text-center">Qty</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="w-20" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayItems.map((it) => (
                    <TableRow key={it.id}>
                      <TableCell className="pl-5">
                        <span className="block font-medium">{it.description}</span>
                        <span className="text-xs text-muted-foreground">{it.room ?? ""}</span>
                      </TableCell>
                      <TableCell className="tabular text-sm">
                        {it.pricing_method === "sqm" ? (
                          <>
                            {it.width_mm} × {it.drop_mm}
                            <span className="block text-xs text-muted-foreground">{Number(it.fullness)}× fullness</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-center tabular">{it.quantity}</TableCell>
                      <TableCell className="text-right tabular">
                        {money(it.unit_price)}
                        <span className="text-xs text-muted-foreground">{it.pricing_method === "sqm" ? "/m²" : ""}</span>
                      </TableCell>
                      <TableCell className="text-right tabular font-semibold">{money(it.display_line_total)}</TableCell>
                      <TableCell>
                        {canWrite && (
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" aria-label="Edit line" onClick={() => openEditLine(it)}>
                              <Pencil />
                            </Button>
                            {canDelete && (
                              <Button variant="ghost" size="icon" aria-label="Remove line" onClick={() => setDeleteItem(it)}>
                                <Trash2 className="text-destructive" />
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={4} className="pl-5 text-right">
                      Subtotal
                    </TableCell>
                    <TableCell className="text-right tabular font-bold">{money(displaySubtotal)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          )}
        </SectionCard>

        <div className="space-y-6">
          <SectionCard
            title="Summary"
            actions={
              canWrite && (
                <Button variant="ghost" size="sm" onClick={() => setEditHeader(true)}>
                  <Pencil /> Edit
                </Button>
              )
            }
          >
            <DetailRow label="Subtotal" value={money(displaySubtotal)} />
            <DetailRow label={`Discount (${Number(q.discount_percent)}%)`} value={`−${money(displayDiscount)}`} />
            <DetailRow label={`GST (${Number(q.tax_percent)}%)`} value={money(displayTax)} />
            <div className="mt-3 flex items-center justify-between rounded-lg bg-primary-soft px-3 py-3">
              <span className="text-sm font-semibold text-accent-foreground">Total</span>
              <span className="tabular text-xl font-bold text-accent-foreground">{money(displayTotal)}</span>
            </div>
          </SectionCard>
          {(q.approved_at || q.customer_response_note) && (
            <SectionCard title="Customer response">
              {q.approved_at && (
                <>
                  <p className="flex items-center gap-2 text-sm font-semibold text-success">
                    <PenLine className="size-4" /> Approved online by {q.approved_name}
                  </p>
                  <p className="text-xs text-muted-foreground">{fmtDate(q.approved_at, "d MMM yyyy, h:mm a")}</p>
                  {q.signature && (
                    <img src={q.signature} alt={`Signature of ${q.approved_name ?? "customer"}`} className="mt-3 h-24 w-full rounded-lg border bg-card object-contain" />
                  )}
                </>
              )}
              {q.customer_response_note && (
                <p className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">“{q.customer_response_note}”</p>
              )}
            </SectionCard>
          )}
          {q.parent_quote_id && (
            <Link
              to="/quotations/$quoteId"
              params={{ quoteId: q.parent_quote_id }}
              className="block text-xs font-semibold text-primary hover:underline"
            >
              View original quote
            </Link>
          )}
          <SectionCard title="Customer">
            <DetailRow label="Name" value={q.customer?.full_name} />
            <DetailRow label="Email" value={q.customer?.email ?? "—"} />
            <DetailRow label="Phone" value={q.customer?.phone ?? "—"} />
            <DetailRow label="Address" value={[q.customer?.address, q.customer?.suburb].filter(Boolean).join(", ") || "—"} />
          </SectionCard>
          {q.notes && (
            <SectionCard title="Notes">
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{q.notes}</p>
            </SectionCard>
          )}
          {canDelete && (
            <Button variant="ghost" className="w-full text-destructive hover:text-destructive" onClick={() => setDeleteQuote(true)}>
              <Trash2 /> Delete quotation
            </Button>
          )}
        </div>
      </div>

      <Dialog open={lineOpen} onOpenChange={setLineOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingItem ? "Edit line" : "Add line"}</DialogTitle>
            <DialogDescription>Pick a product to fill in the rate automatically, or type a custom line.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {!!measurements.data?.length && (
              <div className="sm:col-span-2">
                <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Fill from Customer Measurement (optional)</Label>
                <Select
                  value=""
                  onValueChange={(mId) => {
                    const m = measurements.data?.find((x) => x.id === mId);
                    if (!m) return;
                    setLine((l) => ({
                      ...l,
                      room: m.room,
                      width_mm: String(m.width_mm),
                      drop_mm: String(m.drop_mm),
                      description: l.description.trim()
                        ? l.description
                        : `${m.room}${m.window_name ? ` · ${m.window_name}` : ""}`,
                    }));
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select a recorded window measurement..." />
                  </SelectTrigger>
                  <SelectContent>
                    {measurements.data.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.room}
                        {m.window_name ? ` – ${m.window_name}` : ""} ({m.width_mm} × {m.drop_mm} mm)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="sm:col-span-2">
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Product</Label>
              <Select value={line.product_id} onValueChange={pickProduct}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose from catalogue (optional)" />
                </SelectTrigger>
                <SelectContent>
                  {(products.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                      {p.color ? ` – ${p.color}` : ""} · {money(p.unit_price)}
                      {p.pricing_method === "sqm" ? "/m²" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Description *</Label>
              <Input value={line.description} onChange={(e) => setLine({ ...line, description: e.target.value })} />
            </div>
            <div>
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Room</Label>
              <Input value={line.room} onChange={(e) => setLine({ ...line, room: e.target.value })} placeholder="e.g. Master bedroom" />
            </div>
            <div>
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Pricing</Label>
              <Select value={line.pricing_method} onValueChange={(v) => setLine({ ...line, pricing_method: v })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRICING_METHODS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {line.pricing_method === "sqm" && (
              <>
                <div>
                  <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Width (mm) *</Label>
                  <Input type="number" min={1} value={line.width_mm} onChange={(e) => setLine({ ...line, width_mm: e.target.value })} />
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Drop (mm) *</Label>
                  <Input type="number" min={1} value={line.drop_mm} onChange={(e) => setLine({ ...line, drop_mm: e.target.value })} />
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Fullness</Label>
                  <Input type="number" min={0.1} step="0.1" value={line.fullness} onChange={(e) => setLine({ ...line, fullness: e.target.value })} />
                </div>
              </>
            )}
            <div>
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Quantity *</Label>
              <Input type="number" min={1} value={line.quantity} onChange={(e) => setLine({ ...line, quantity: e.target.value })} />
            </div>
            <div>
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Rate {line.pricing_method === "sqm" ? "per m²" : "per unit"} *
              </Label>
              <Input type="number" min={0} step="0.01" value={line.unit_price} onChange={(e) => setLine({ ...line, unit_price: e.target.value })} />
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-lg bg-muted px-4 py-3">
            <span className="text-sm text-muted-foreground">Line total</span>
            <span className="tabular text-lg font-bold">{money(preview)}</span>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLineOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void saveLine()} disabled={savingLine}>
              {savingLine && <Loader2 className="animate-spin" />} {editingItem ? "Save line" : "Add line"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={editHeader} onOpenChange={setEditHeader}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit quotation</DialogTitle>
            <DialogDescription>Totals recalculate automatically when you save.</DialogDescription>
          </DialogHeader>
          <RecordForm
            record={q}
            onCancel={() => setEditHeader(false)}
            onSubmit={saveHeader}
            fields={[
              { name: "issue_date", label: "Issue date", type: "date", required: true },
              { name: "valid_until", label: "Valid until", type: "date", required: true },
              { name: "discount_percent", label: "Discount %", type: "number", min: 0, max: 100, step: "0.01", required: true },
              { name: "tax_percent", label: "GST %", type: "number", min: 0, step: "0.01", required: true },
              { name: "notes", label: "Notes for customer", type: "textarea" },
            ]}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDelete open={!!deleteItem} onOpenChange={(o) => !o && setDeleteItem(null)} title="Remove this line?" description="The quote total will update." onConfirm={removeItem} />
      <ConfirmDelete open={deleteQuote} onOpenChange={setDeleteQuote} title="Delete this quotation?" onConfirm={removeQuote} />

      <Dialog open={importMeasureOpen} onOpenChange={setImportMeasureOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Import from measurements</DialogTitle>
            <DialogDescription>
              Select windows measured for {q.customer?.full_name} to automatically price and add them to this quote.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label className="mb-1 block text-xs font-semibold">Assign Product / Fabric</Label>
              <Select value={measureProductId} onValueChange={onSelectImportProduct}>
                <SelectTrigger>
                  <SelectValue placeholder="— Select product or use custom rate below —" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Custom Rate (No Product) —</SelectItem>
                  {products.data?.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} {p.color ? `(${p.color})` : ""} · {money(p.unit_price)} {p.pricing_method === "sqm" ? "/m²" : "/unit"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <Label className="mb-1 block text-xs font-semibold">Pricing</Label>
                <Select value={measurePricingMethod} onValueChange={setMeasurePricingMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRICING_METHODS.map((pm) => (
                      <SelectItem key={pm.value} value={pm.value}>
                        {pm.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-1 block text-xs font-semibold">
                  Rate {measurePricingMethod === "sqm" ? "(per m²)" : "(per unit)"} *
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={measureRate}
                  onChange={(e) => setMeasureRate(e.target.value)}
                  placeholder="Enter rate"
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs font-semibold">Fullness Multiplier</Label>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  max="4"
                  disabled={measurePricingMethod !== "sqm"}
                  value={measureFullness}
                  onChange={(e) => setMeasureFullness(e.target.value)}
                  placeholder="2.0"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs font-semibold">Select Windows ({selectedMeasureIds.length} selected)</Label>
                {measurements.data?.length ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs text-primary"
                    onClick={() => {
                      if (selectedMeasureIds.length === measurements.data?.length) {
                        setSelectedMeasureIds([]);
                      } else {
                        setSelectedMeasureIds(measurements.data?.map((m) => m.id) ?? []);
                      }
                    }}
                  >
                    {selectedMeasureIds.length === measurements.data?.length ? "Deselect all" : "Select all"}
                  </Button>
                ) : null}
              </div>

              {!measurements.data?.length ? (
                <p className="text-xs text-muted-foreground p-4 text-center border rounded-lg bg-muted/30">
                  No measurements recorded for this customer yet. You can schedule a measurement in the Measurements module or from the Customer profile.
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto border rounded-lg p-2 bg-muted/10">
                  {measurements.data.map((m) => {
                    const checked = selectedMeasureIds.includes(m.id);
                    const estPrice = lineTotal({
                      pricing_method: measurePricingMethod,
                      width_mm: m.width_mm,
                      drop_mm: m.drop_mm,
                      fullness: measurePricingMethod === "sqm" ? Number(measureFullness) || 2 : 1,
                      quantity: 1,
                      unit_price: Number(measureRate) || 0,
                    });
                    return (
                      <div
                        key={m.id}
                        onClick={() => {
                          setSelectedMeasureIds((prev) =>
                            prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                          );
                        }}
                        className={`flex items-center justify-between p-2.5 rounded-md border text-xs cursor-pointer transition-colors ${
                          checked ? "bg-primary/10 border-primary/40 font-medium" : "hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Checkbox checked={checked} onCheckedChange={() => {}} />
                          <div>
                            <span className="font-semibold block">{m.room}</span>
                            <span className="text-[11px] text-muted-foreground">
                              {m.window_name ? `${m.window_name} · ` : ""}
                              {m.width_mm} × {m.drop_mm} mm · {((m.width_mm * m.drop_mm) / 1000000).toFixed(2)} m²
                            </span>
                          </div>
                        </div>
                        <span className="font-semibold tabular text-foreground">
                          {money(estPrice)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedMeasureIds.length > 0 && (
              <div className="flex items-center justify-between rounded-lg bg-muted px-4 py-2.5 text-sm">
                <span className="text-muted-foreground">Estimated amount to add</span>
                <span className="tabular text-base font-bold">
                  {money(
                    (measurements.data ?? [])
                      .filter((m) => selectedMeasureIds.includes(m.id))
                      .reduce(
                        (sum, m) =>
                          sum +
                          lineTotal({
                            pricing_method: measurePricingMethod,
                            width_mm: m.width_mm,
                            drop_mm: m.drop_mm,
                            fullness: measurePricingMethod === "sqm" ? Number(measureFullness) || 2 : 1,
                            quantity: 1,
                            unit_price: Number(measureRate) || 0,
                          }),
                        0,
                      ),
                  )}
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setImportMeasureOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void importMeasurements()} disabled={importing || !selectedMeasureIds.length}>
                {importing ? <Loader2 className="animate-spin" /> : <Ruler />} Import {selectedMeasureIds.length} Window(s)
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
