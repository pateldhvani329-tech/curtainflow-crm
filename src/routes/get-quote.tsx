import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { FUNNEL, summarizeAnswers, validateContact, type FunnelCategory } from "@/lib/quote-funnel";
import { sanitizePhoneNumber } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/crm/brand-logo";

const TITLE = "Get a Free Curtain & Blind Quote";
const DESC = "Tell us about your windows in a few quick steps and our team will get back to you with a free measure and quote.";

export const Route = createFileRoute("/get-quote")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GetQuotePage,
});

function GetQuotePage() {
  const [category, setCategory] = useState<FunnelCategory | null>(null);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [contact, setContact] = useState({ name: "", email: "", phone: "", postcode: "", details: "", consent: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const total = category ? category.steps.length + 2 : 1;
  const current = category ? step + 2 : 1;
  const onContact = category && step === category.steps.length;
  const q = category && !onContact ? category.steps[step] : null;

  const reset = () => {
    setCategory(null);
    setStep(0);
    setAnswers({});
    setError(null);
    setDone(null);
    setContact({ name: "", email: "", phone: "", postcode: "", details: "", consent: false });
  };

  const back = () => {
    setError(null);
    if (step === 0) setCategory(null);
    else setStep(step - 1);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!category) return;
    const invalid = validateContact(contact);
    if (invalid) return setError(invalid);
    setError(null);
    setBusy(true);
    const { data, error: err } = await supabase.rpc("submit_quote_request", {
      _full_name: contact.name.trim(),
      _email: contact.email.trim(),
      _phone: contact.phone.trim(),
      _postcode: contact.postcode.trim(),
      _product_interest: summarizeAnswers(category, answers),
      _details: contact.details.trim(),
      _consent: contact.consent,
    });
    setBusy(false);
    if (err) return setError(err.message);
    setDone(data ?? "");
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-navy-gradient px-4 py-8 text-sidebar-accent-foreground sm:px-6 sm:py-10">
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-10 w-36 object-contain object-left" />
          </div>
          <h1 className="mt-6 break-words text-2xl font-bold sm:text-3xl">{TITLE}</h1>
          <p className="mt-2 text-sidebar-foreground">{DESC}</p>
        </div>
      </header>

      <main className="mx-auto -mt-6 max-w-2xl px-4 pb-16">
        <div className="surface min-w-0 p-4 sm:p-8">
          {done !== null ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto size-12 text-success" />
              <h2 className="mt-4 text-2xl font-bold">Thank you!</h2>
              <p className="mt-2 text-muted-foreground">
                We've received your request{done ? ` (reference ${done})` : ""}. Our team will contact you shortly to book a free measure.
              </p>
              <Button variant="outline" className="mt-6" onClick={reset}>
                Start a new request
              </Button>
            </div>
          ) : (
            <>
              <div className="mb-6 flex items-center gap-3">
                <Progress value={(current / total) * 100} className="h-2" />
                <span className="w-10 text-right text-xs font-semibold text-muted-foreground">
                  {Math.round((current / total) * 100)}%
                </span>
              </div>

              {!category && (
                <>
                  <h2 className="text-xl font-bold">Select an option to begin</h2>
                  <div className="mt-5 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                    {FUNNEL.map((c) => (
                      <OptionButton key={c.id} label={c.label} onClick={() => { setCategory(c); setStep(0); setAnswers({}); }} />
                    ))}
                  </div>
                </>
              )}

              {q && (
                <>
                  <h2 className="text-xl font-bold">{q.question}</h2>
                  <div className="mt-5 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                    {q.options.map((o) => (
                      <OptionButton
                        key={o}
                        label={o}
                        selected={answers[q.key] === o}
                        onClick={() => {
                          setAnswers((a) => ({ ...a, [q.key]: o }));
                          setStep(step + 1);
                        }}
                      />
                    ))}
                  </div>
                  <Button variant="ghost" className="mt-6" onClick={back}>
                    <ArrowLeft /> Previous
                  </Button>
                </>
              )}

              {onContact && category && (
                <form onSubmit={submit} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold">Get in touch!</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{summarizeAnswers(category, answers)}</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Label htmlFor="q-name">Full name *</Label>
                      <Input id="q-name" maxLength={120} value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} className="mt-1.5" />
                    </div>
                    <div>
                      <Label htmlFor="q-email">Email</Label>
                      <Input id="q-email" type="email" maxLength={255} value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} className="mt-1.5" />
                    </div>
                    <div>
                      <Label htmlFor="q-phone">Phone</Label>
                      <Input
                        id="q-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={contact.phone}
                        onChange={(e) =>
                          setContact({
                            ...contact,
                            phone: sanitizePhoneNumber(e.target.value),
                          })
                        }
                        className="mt-1.5"
                        aria-invalid={error === "Please enter a valid 10-digit phone number"}
                      />
                      {error === "Please enter a valid 10-digit phone number" && (
                        <p
                          className="mt-1 text-sm font-medium text-destructive"
                          role="alert"
                        >
                          {error}
                        </p>
                      )}
                    </div>
                    <div>
                      <Label htmlFor="q-postcode">Postcode</Label>
                      <Input id="q-postcode" maxLength={10} value={contact.postcode} onChange={(e) => setContact({ ...contact, postcode: e.target.value })} className="mt-1.5" />
                    </div>
                    <div className="sm:col-span-2">
                      <Label htmlFor="q-details">Anything else we should know?</Label>
                      <Textarea id="q-details" maxLength={2000} rows={3} value={contact.details} onChange={(e) => setContact({ ...contact, details: e.target.value })} className="mt-1.5" />
                    </div>
                  </div>
                  <label className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <Checkbox checked={contact.consent} onCheckedChange={(v) => setContact({ ...contact, consent: v === true })} className="mt-0.5" />
                    I agree to have my details stored and used to contact me about this quote.
                  </label>
                  {error && <p className="text-sm font-medium text-destructive">{error}</p>}
                  <div className="flex justify-between gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={back}>
                      <ArrowLeft /> Previous
                    </Button>
                    <Button type="submit" disabled={busy}>
                      {busy && <Loader2 className="animate-spin" />} Send request
                    </Button>
                  </div>
                </form>
              )}

              {category && (
                <button type="button" onClick={reset} className="mt-6 block text-xs text-muted-foreground underline-offset-2 hover:underline">
                  Reset form
                </button>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function OptionButton({ label, selected, onClick }: { label: string; selected?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-xl border bg-card px-4 py-5 text-sm font-semibold transition-colors hover:border-primary hover:bg-primary/5",
        selected && "border-primary bg-primary/10 text-primary",
      )}
    >
      {label}
    </button>
  );
}
