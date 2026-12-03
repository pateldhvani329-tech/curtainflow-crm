import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, startOfMonth, subMonths } from "date-fns";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, FileSpreadsheet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { humanize } from "@/lib/constants";
import { downloadCsv } from "@/lib/csv";
import { compactMoney, fmtDate, money } from "@/lib/format";
import { invoiceState } from "@/lib/invoice";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader, SectionCard, StatCard } from "@/components/crm/page-header";

export const Route = createFileRoute("/_app/reports")({
  head: () => pageHead("Reports & BAS Analytics", "Sales, GST breakdown, aged debtors, and product mix."),
  component: ReportsPage,
});

function ReportsPage() {
  const [range, setRange] = useState("6");
  const months = Number(range);

  const data = useQuery({
    queryKey: ["reports-data"],
    queryFn: async () => {
      const [payments, invoices, quotes, items, orders] = await Promise.all([
        supabase.from("payments").select("amount, paid_on, method, kind"),
        supabase.from("invoices").select("invoice_number, issue_date, due_date, subtotal, tax_amount, total, amount_paid, status, customer:customers(full_name)"),
        supabase.from("quotations").select("id, status, total, issue_date"),
        supabase.from("quotation_items").select("line_total, quotation_id, product:products(category, name)"),
        supabase.from("orders").select("total, status, order_date, customer:customers(full_name)"),
      ]);
      return {
        payments: payments.data ?? [],
        invoices: invoices.data ?? [],
        quotes: quotes.data ?? [],
        items: items.data ?? [],
        orders: orders.data ?? [],
      };
    },
  });

  const r = useMemo(() => {
    if (!data.data) return null;
    const d = data.data;
    const since = format(startOfMonth(subMonths(new Date(), months - 1)), "yyyy-MM-dd");

    const series = Array.from({ length: months }).map((_, i) => {
      const dt = subMonths(new Date(), months - 1 - i);
      return { key: format(dt, "yyyy-MM"), label: format(dt, "MMM yy"), revenue: 0, sales: 0 };
    });

    for (const p of d.payments) {
      if (p.paid_on >= since && p.kind === "payment") {
        const m = series.find((x) => x.key === p.paid_on.slice(0, 7));
        if (m) m.revenue += Number(p.amount);
      }
    }

    const filteredInvoices = d.invoices.filter((i) => i.issue_date >= since);
    const grossInvoiced = filteredInvoices.reduce((s, i) => s + Number(i.total), 0);
    const gstCollected = filteredInvoices.reduce((s, i) => s + Number(i.tax_amount), 0);
    const netSales = filteredInvoices.reduce((s, i) => s + Number(i.subtotal), 0);

    const receivables = d.invoices
      .filter((i) => i.status !== "paid")
      .map((i) => ({
        ...i,
        balance: Math.max(0, Number(i.total) - Number(i.amount_paid)),
        state: invoiceState(i),
      }))
      .sort((a, b) => a.due_date.localeCompare(b.due_date));

    return {
      series,
      grossInvoiced,
      gstCollected,
      netSales,
      receivables,
      filteredInvoices,
    };
  }, [data.data, months]);

  // CSV: Australian BAS / GST Tax Export
  const exportBasGst = () => {
    if (!r) return;
    downloadCsv(`BAS-GST-Report-${months}M.csv`, [
      ["Invoice #", "Customer", "Issue Date", "Subtotal (ex GST)", "GST (10%)", "Total (inc GST)", "Status"],
      ...r.filteredInvoices.map((i) => [
        i.invoice_number,
        i.customer?.full_name ?? "",
        i.issue_date,
        Number(i.subtotal).toFixed(2),
        Number(i.tax_amount).toFixed(2),
        Number(i.total).toFixed(2),
        i.status,
      ]),
      [],
      ["SUMMARY TOTALS", "", "", r.netSales.toFixed(2), r.gstCollected.toFixed(2), r.grossInvoiced.toFixed(2), ""],
    ]);
  };

  // CSV: Aged Debtors Export
  const exportDebtors = () => {
    if (!r) return;
    downloadCsv("Aged-Debtors.csv", [
      ["Invoice #", "Customer", "Due Date", "Total Invoiced", "Amount Paid", "Balance Owing", "Status"],
      ...r.receivables.map((i) => [
        i.invoice_number,
        i.customer?.full_name ?? "",
        i.due_date,
        Number(i.total).toFixed(2),
        Number(i.amount_paid).toFixed(2),
        i.balance.toFixed(2),
        i.state,
      ]),
    ]);
  };

  if (data.isLoading || !r) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Reports & Financial Analytics</h1>
          <p className="text-sm text-muted-foreground">GST breakdown, aged debtors, and executive cashflow reports.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={range} onValueChange={setRange}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="3">Last 3 months</SelectItem>
              <SelectItem value="6">Last 6 months</SelectItem>
              <SelectItem value="12">Last 12 months</SelectItem>
            </SelectContent>
          </Select>

          <Button variant="outline" size="sm" onClick={exportBasGst}>
            <FileSpreadsheet className="mr-1.5 size-3.5" /> Export BAS/GST
          </Button>

          <Button variant="outline" size="sm" onClick={exportDebtors}>
            <Download className="mr-1.5 size-3.5" /> Export Debtors
          </Button>
        </div>
      </div>

      {/* Australian GST & Tax Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Gross Invoiced (Inc GST)"
          value={money(r.grossInvoiced)}
          description={`Past ${months} months`}
        />
        <StatCard
          title="Net Sales (Ex GST)"
          value={money(r.netSales)}
          description="Net revenue earned"
        />
        <StatCard
          title="GST Payable (10%)"
          value={money(r.gstCollected)}
          description="Total GST collected for BAS"
        />
      </div>

      {/* Revenue Graph */}
      <SectionCard title="Cashflow Trend (Collections)">
        <div className="h-72 w-full pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={r.series}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="label" className="text-xs" />
              <YAxis tickFormatter={(v) => `$${v / 1000}k`} className="text-xs" />
              <Tooltip formatter={(v: any) => [money(v), "Revenue"]} />
              <Bar dataKey="revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>
    </div>
  );
}
