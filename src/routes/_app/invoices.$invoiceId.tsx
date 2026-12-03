import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Download, FileCheck2, MessageCircle, Plus, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useCompanySettings } from "@/lib/lookups";
import { PAYMENT_METHODS, WRITE_ROLES, humanize } from "@/lib/constants";
import { fmtDate, money, todayISO } from "@/lib/format";
import { buildInvoiceWhatsApp, invoiceState } from "@/lib/invoice";
import { invoicePdf, receiptPdf } from "@/lib/pdf";
import { validatePaymentAmount, type PaymentKind } from "@/lib/payments";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { UpiQrCard } from "@/components/crm/upi-qr-card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { StatusBadge } from "@/components/crm/status-badge";
import { EmptyState, SectionCard } from "@/components/crm/page-header";

export const Route = createFileRoute("/_app/invoices/$invoiceId")({
  head: () => pageHead("Invoice", "Invoice details, payments received, balance owing and PDF download."),
  component: InvoiceDetail,
});

function InvoiceDetail() {
  const { invoiceId } = Route.useParams();
  const qc = useQueryClient();
  const { can } = useAuth();
  const settings = useCompanySettings();
  const [payKind, setPayKind] = useState<PaymentKind | null>(null);

  const inv = useQuery({
    queryKey: ["invoices", invoiceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*, customer:customers(*), order:orders(id, order_number, quotation:quotations(quotation_items(*))), payments(*)")
        .eq("id", invoiceId)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["invoices"] });
    void qc.invalidateQueries({ queryKey: ["orders"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const recordPayment = async (payload: Payload) => {
    if (!inv.data || !payKind) return;
    const amt = Number(payload.amount);
    const err = validatePaymentAmount(payKind, amt, Number(inv.data.total), Number(inv.data.amount_paid));
    if (err) {
      toast.error(err);
      return;
    }

    const { error } = await supabase.from("payments").insert({
      invoice_id: invoiceId,
      amount: amt,
      method: String(payload.method),
      paid_on: payload.paid_on ? String(payload.paid_on) : todayISO(),
      reference: payload.reference ? String(payload.reference) : null,
      notes: payload.notes ? String(payload.notes) : null,
      kind: payKind,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(payKind === "refund" ? "Refund recorded" : "Payment recorded");
    setPayKind(null);
    refresh();
  };

  if (inv.isLoading) return <Skeleton className="h-96 w-full" />;
  if (inv.error || !inv.data) return <EmptyState title="Invoice not found" description={inv.error?.message ?? "Could not load invoice"} />;

  const invoice = inv.data;
  const balance = Math.max(0, Number(invoice.total) - Number(invoice.amount_paid));
  const percentPaid = Number(invoice.total) > 0 ? Math.min(100, Math.round((Number(invoice.amount_paid) / Number(invoice.total)) * 100)) : 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const quoteItems = ((invoice.order as any)?.quotation?.quotation_items ?? []) as any[];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
            <Link to="/invoices"><ArrowLeft className="mr-1 size-4" /> All invoices</Link>
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{invoice.invoice_number}</h1>
            <StatusBadge value={invoiceState(invoice)} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Customer: <Link to="/customers/$customerId" params={{ customerId: invoice.customer_id }} className="font-medium text-foreground hover:underline">{invoice.customer?.full_name}</Link>
            {" · "}Due {fmtDate(invoice.due_date)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void invoicePdf({
                company: settings.data ?? null,
                customer: invoice.customer,
                invoice,
                orderNumber: invoice.order?.order_number ?? null,
                items: quoteItems,
                payments: (invoice.payments ?? []).map((p: any) => ({
                  paid_on: p.paid_on,
                  method: p.method,
                  reference: p.reference ?? null,
                  amount: Number(p.amount),
                  kind: p.kind ?? null,
                })),
              }).catch((error: unknown) => {
                toast.error(
                  error instanceof Error ? error.message : "Could not generate invoice PDF",
                );
              });
            }}
          >
            <Download className="mr-1.5 size-3.5" /> Invoice PDF
          </Button>

          <Button variant="outline" size="sm" asChild>
            <a
              href={buildInvoiceWhatsApp({
                customerName: invoice.customer?.full_name || "Customer",
                invoiceNumber: invoice.invoice_number,
                total: Number(invoice.total),
                balance,
                dueDate: fmtDate(invoice.due_date),
                bankDetails: settings.data?.bank_details ?? null,
              })}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="mr-1.5 size-3.5 text-emerald-600" /> WhatsApp
            </a>
          </Button>

          {can(WRITE_ROLES.payments) && balance > 0 && (
            <Button size="sm" onClick={() => setPayKind("payment")}>
              <Plus className="mr-1.5 size-3.5" /> Record payment
            </Button>
          )}

          {can(WRITE_ROLES.payments) && Number(invoice.amount_paid) > 0 && (
            <Button size="sm" variant="outline" onClick={() => setPayKind("refund")}>
              <Undo2 className="mr-1.5 size-3.5" /> Record refund
            </Button>
          )}
        </div>
      </div>

      {/* Payment Progress Summary */}
      <SectionCard title="Payment summary">
        <div className="space-y-3">
          <div className="flex justify-between text-sm">
            <span>Paid: <strong>{money(invoice.amount_paid)}</strong> of {money(invoice.total)}</span>
            <span className="font-semibold text-primary">{percentPaid}%</span>
          </div>
          <Progress value={percentPaid} className="h-2.5" />
          <div className="flex justify-between text-xs text-muted-foreground pt-1">
            <span>Issue Date: {fmtDate(invoice.issue_date)}</span>
            <span>Balance Remaining: <strong className="text-foreground">{money(balance)}</strong></span>
          </div>
        </div>
      </SectionCard>

      {balance > 0 && (
        <UpiQrCard
          companyName={settings.data?.company_name}
          bankDetails={settings.data?.bank_details}
          amount={balance}
          invoiceNumber={invoice.invoice_number}
          currency={settings.data?.currency}
        />
      )}

      {/* Payments History Table */}
      <SectionCard title="Payments & Receipts">
        {(invoice.payments ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Receipt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoice.payments.map((p: any) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{fmtDate(p.paid_on)}</TableCell>
                  <TableCell>{humanize(p.method)}</TableCell>
                  <TableCell className="text-muted-foreground">{p.reference || "—"}</TableCell>
                  <TableCell className={`text-right font-semibold ${p.kind === "refund" ? "text-destructive" : "text-emerald-600"}`}>
                    {p.kind === "refund" ? `-${money(p.amount)}` : money(p.amount)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                       
receiptPdf({
  company: settings.data ?? null,
  customer: invoice.customer,
  invoice,
  payment: p,
})

                      }
                    >
                      <FileCheck2 className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      {/* Payment Modal */}
      <Dialog open={payKind !== null} onOpenChange={() => setPayKind(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{payKind === "refund" ? "Record Refund" : "Record Payment"}</DialogTitle>
            <DialogDescription>
              {payKind === "refund"
                ? `Max refund allowed: ${money(invoice.amount_paid)}`
                : `Max payment allowed: ${money(balance)}`}
            </DialogDescription>
          </DialogHeader>
          <RecordForm
            fields={[
              {
                name: "amount",
                label: "Amount ($)",
                type: "number",
                min: 0.01,
                max: payKind === "refund" ? Number(invoice.amount_paid) : balance,
                step: "0.01",
                required: true,
              },
              {
                name: "method",
                label: "Payment Method",
                type: "select",
                options: PAYMENT_METHODS,
                required: true,
              },
              { name: "paid_on", label: "Date Paid", type: "date", required: true },
              { name: "reference", label: "Reference / Transaction ID", type: "text" },
              { name: "notes", label: "Notes", type: "textarea" },
            ]}
            prefill={{
              amount: payKind === "refund" ? Number(invoice.amount_paid) : balance,
              method: "bank_transfer",
              paid_on: todayISO(),
            }}
            onSubmit={recordPayment}
            onCancel={() => setPayKind(null)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
    