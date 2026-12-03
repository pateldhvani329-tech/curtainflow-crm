import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, Loader2, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate, money } from "@/lib/format";
import { quotationPdf } from "@/lib/pdf";
import { getActiveCurrency } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { SignaturePad } from "@/components/crm/signature-pad";
import { BrandLogo } from "@/components/crm/brand-logo";

export const Route = createFileRoute("/q/$token")({
  head: () => ({
    meta: [
      { title: "Your quotation · CurtainFlow" },
      { name: "description", content: "Review your curtain and blind quotation, then approve and sign it online." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Your quotation · CurtainFlow" },
      { property: "og:description", content: "Review your curtain and blind quotation, then approve and sign it online." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicQuote,
});

type PublicQuoteData = {
  quote: {
    quote_number: string;
    status: string;
    issue_date: string;
    valid_until: string;
    subtotal: number;
    discount_percent: number;
    discount_amount: number;
    tax_percent: number;
    tax_amount: number;
    total: number;
    notes: string | null;
    approved_at: string | null;
    approved_name: string | null;
    revision: number;
  };
  customer: { full_name: string };
  company: {
    company_name: string;
    abn: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    tax_label: string;
    quote_terms: string | null;
  } | null;
  items: { description: string; room: string | null; width_mm: number; drop_mm: number; quantity: number; line_total: number }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function PublicQuote() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["public-quote", token],
    enabled: UUID.test(token),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_quote", { _token: token });
      if (error) throw error;
      return (data ?? null) as unknown as PublicQuoteData | null;
    },
  });

  const respond = async (accept: boolean) => {
    setError(null);
    if (accept && name.trim().length < 2) return setError("Please type your full name.");
    if (accept && !signature) return setError("Please sign in the box above.");
    setBusy(accept ? "accept" : "decline");
    try {
      const { data: response, error: err } = await supabase.rpc(
        "respond_public_quote",
        {
          _token: token,
          _accept: accept,
          _name: name.trim(),
          _signature: signature ?? "",
          _note: note.trim(),
        },
      );
      if (err) return setError(err.message);
      if (response !== (accept ? "accepted" : "declined")) {
        return setError("Could not save your response. Please try again.");
      }
      void qc.invalidateQueries({ queryKey: ["public-quote", token] });
      if (accept) {
        void qc.invalidateQueries({ queryKey: ["orders"] });
        void qc.invalidateQueries({ queryKey: ["quotations"] });
        void qc.invalidateQueries({ queryKey: ["dashboard"] });
      }
    } catch {
      setError("Could not save your response. Please check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const d = query.data;
  const company = d?.company;
  const expired = d ? d.quote.valid_until < new Date().toISOString().slice(0, 10) : false;
  const answered = d && ["accepted", "declined"].includes(d.quote.status);

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-navy-gradient px-6 py-10 text-sidebar-accent-foreground">
        <div className="mx-auto max-w-3xl">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo className="h-10 w-32 shrink-0 object-contain object-left sm:w-36" />
            <span className="min-w-0 truncate font-display text-base font-bold sm:text-lg">
              {company?.company_name ?? "Vision Blinds"}
            </span>
          </div>
          <h1 className="mt-6 text-3xl font-bold">Your quotation</h1>
          {d && (
            <p className="mt-2 text-sidebar-foreground">
              {d.quote.quote_number}
              {d.quote.revision > 1 ? ` (revision ${d.quote.revision})` : ""} · prepared for {d.customer.full_name}
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto -mt-6 max-w-3xl space-y-6 px-4 pb-16">
        {query.isLoading ? (
          <Skeleton className="h-96 w-full" />
        ) : !d ? (
          <div className="surface p-8 text-center">
            <XCircle className="mx-auto size-10 text-danger" />
            <h2 className="mt-3 text-xl font-bold">Quote not found</h2>
            <p className="mt-1 text-sm text-muted-foreground">This link is not valid. Please contact us for a new link.</p>
          </div>
        ) : (
          <>
            <section className="surface p-6">
              <div className="flex flex-wrap items-center justify-between pb-4 border-b border-border mb-4 gap-2">
                <div>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Quotation Details</span>
                  <p className="text-sm font-bold text-foreground">{d.quote.quote_number}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    if (!d) return;
                    void quotationPdf({
                      company: company
                        ? {
                            ...company,
                            website: null,
                            bank_details: null,
                          }
                        : null,
                      customer: {
                        full_name: d.customer.full_name,
                        email: null,
                        phone: null,
                        address: null,
                        suburb: null,
                        state: null,
                        postcode: null,
                      },
                      quote: {
                        ...d.quote,
                        discount_percent: Number(d.quote.discount_percent),
                        discount_amount: Number(d.quote.discount_amount),
                        tax_percent: Number(d.quote.tax_percent),
                        tax_amount: Number(d.quote.tax_amount),
                        total: Number(d.quote.total),
                      },
                      approval: d.quote.approved_at
                        ? { name: d.quote.approved_name ?? "", date: d.quote.approved_at, signature: signature ?? null }
                        : null,
                      items: d.items.map((it) => ({
                        ...it,
                        pricing_method: "sqm",
                        fullness: 1,
                        unit_price: it.line_total / (it.quantity || 1),
                      })),
                      currency: getActiveCurrency(),
                    });
                  }}
                >
                  <Download className="size-3.5" /> Download PDF
                </Button>
              </div>
              <div className="grid gap-2 text-sm sm:grid-cols-3">
                <Info label="Issued" value={fmtDate(d.quote.issue_date)} />
                <Info label="Valid until" value={fmtDate(d.quote.valid_until)} />
                <Info label="Total (inc. GST)" value={money(d.quote.total)} strong />
              </div>
              <div className="mt-6 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="py-2 pr-3">Item</th>
                      <th className="py-2 pr-3">Size (mm)</th>
                      <th className="py-2 pr-3 text-center">Qty</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((it, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="py-3 pr-3">
                          <span className="block font-medium">{it.description}</span>
                          {it.room && <span className="text-xs text-muted-foreground">{it.room}</span>}
                        </td>
                        <td className="tabular py-3 pr-3">{it.width_mm ? `${it.width_mm} × ${it.drop_mm}` : "—"}</td>
                        <td className="tabular py-3 pr-3 text-center">{it.quantity}</td>
                        <td className="tabular py-3 text-right font-semibold">{money(it.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
                <Row label="Subtotal" value={money(d.quote.subtotal)} />
                {Number(d.quote.discount_amount) > 0 && (
                  <Row label={`Discount (${Number(d.quote.discount_percent)}%)`} value={`−${money(d.quote.discount_amount)}`} />
                )}
                <Row label={`${company?.tax_label ?? "GST"} (${Number(d.quote.tax_percent)}%)`} value={money(d.quote.tax_amount)} />
                <div className="flex justify-between rounded-lg bg-primary-soft px-3 py-2 font-bold text-accent-foreground">
                  <span>Total</span>
                  <span className="tabular">{money(d.quote.total)}</span>
                </div>
              </div>
              {d.quote.notes && <p className="mt-6 whitespace-pre-wrap text-sm text-muted-foreground">{d.quote.notes}</p>}
              {company?.quote_terms && (
                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer font-semibold">Terms & conditions</summary>
                  <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{company.quote_terms}</p>
                </details>
              )}
            </section>

            <section className="surface p-6">
              {d.quote.status === "accepted" ? (
                <div className="text-center">
                  <CheckCircle2 className="mx-auto size-12 text-success" />
                  <h2 className="mt-3 text-xl font-bold">Quote approved — thank you!</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Signed by {d.quote.approved_name} on {fmtDate(d.quote.approved_at)}. We'll be in touch to schedule your job.
                  </p>
                </div>
              ) : d.quote.status === "declined" ? (
                <div className="text-center">
                  <XCircle className="mx-auto size-12 text-danger" />
                  <h2 className="mt-3 text-xl font-bold">Quote declined</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Thanks for letting us know. Contact us any time if you change your mind.</p>
                </div>
              ) : expired ? (
                <div className="text-center">
                  <h2 className="text-xl font-bold">This quote has expired</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Please contact us{company?.phone ? ` on ${company.phone}` : ""} for an updated quote.</p>
                </div>
              ) : (
                !answered && (
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-xl font-bold">Approve this quote</h2>
                      <p className="mt-1 text-sm text-muted-foreground">Type your name and sign below to accept, or decline with a note.</p>
                    </div>
                    <div>
                      <Label htmlFor="sig-name" className="mb-1.5 block">Full name</Label>
                      <Input id="sig-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jane Smith" />
                    </div>
                    <div>
                      <Label className="mb-1.5 block">Signature</Label>
                      <SignaturePad onChange={setSignature} />
                    </div>
                    <div>
                      <Label htmlFor="sig-note" className="mb-1.5 block">Note (optional)</Label>
                      <Textarea id="sig-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
                    </div>
                    {error && <p className="text-sm font-medium text-destructive">{error}</p>}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button className="flex-1" disabled={!!busy} onClick={() => void respond(true)}>
                        {busy === "accept" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Accept
                      </Button>
                      <Button variant="outline" disabled={!!busy} onClick={() => void respond(false)}>
                        {busy === "decline" ? <Loader2 className="animate-spin" /> : <XCircle />} Decline
                      </Button>
                    </div>
                  </div>
                )
              )}
            </section>
            {company && (
              <p className="text-center text-xs text-muted-foreground">
                {[company.company_name, company.phone, company.email, company.abn ? `ABN ${company.abn}` : null].filter(Boolean).join(" · ")}
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function Info({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`tabular mt-1 ${strong ? "text-lg font-bold" : "font-medium"}`}>{value}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <span>{label}</span>
      <span className="tabular text-foreground">{value}</span>
    </div>
  );
}
