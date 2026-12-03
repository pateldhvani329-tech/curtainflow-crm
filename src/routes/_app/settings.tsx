import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useCompanySettings } from "@/lib/lookups";
import { ROLE_LABELS } from "@/lib/constants";
import { CURRENCY_OPTIONS, setActiveCurrency, type CurrencyCode } from "@/lib/currency";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { RecordForm, type Payload } from "@/components/crm/record-form";
import { PageHeader, SectionCard } from "@/components/crm/page-header";

export const Route = createFileRoute("/_app/settings")({
  head: () => pageHead("Settings", "Company details, tax, quote and invoice defaults, and your profile."),
  component: SettingsPage,
});

function SettingsPage() {
  const { can, profile, roles, refresh } = useAuth();
  const isAdmin = can(["admin"]);
  const qc = useQueryClient();
  const settings = useCompanySettings();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");

  const saveCompany = async (p: Payload) => {
    const { error } = await supabase
      .from("company_settings")
      .update({ ...p, updated_at: new Date().toISOString() } as never)
      .eq("id", 1);
    if (error) return void toast.error(error.message);
    if (p.currency && typeof p.currency === "string") {
      setActiveCurrency(p.currency as CurrencyCode);
    }
    toast.success("Company settings saved");
    void qc.invalidateQueries({ queryKey: ["company_settings"] });
  };

  const saveProfile = async (p: Payload) => {
    if (!profile) return;
    const { error } = await supabase.from("profiles").update(p as never).eq("id", profile.id);
    if (error) return void toast.error(error.message);
    toast.success("Profile saved");
    void refresh();
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return void toast.error("Password must be at least 8 characters");
    if (pw !== pw2) return void toast.error("Passwords do not match");
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return void toast.error(error.message);
    setPw("");
    setPw2("");
    toast.success("Password changed");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Business details used on quotes and invoices, plus your own profile." />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <SectionCard
          title="Company"
          description={isAdmin ? "Shown on PDF quotations and invoices." : "Only admins can change company settings."}
        >
          {settings.isLoading ? (
            <Skeleton className="h-80" />
          ) : isAdmin ? (
            <RecordForm
              record={settings.data ?? null}
              onSubmit={saveCompany}
              submitLabel="Save company settings"
              fields={[
                { name: "company_name", label: "Company name", type: "text", required: true, full: true },
                { name: "abn", label: "ABN", type: "text" },
                { name: "website", label: "Website", type: "text" },
                { name: "email", label: "Email", type: "email" },
                { name: "phone", label: "Phone", type: "tel" },
                { name: "address", label: "Address", type: "text", full: true },
                { name: "currency", label: "Currency", type: "select", options: CURRENCY_OPTIONS, required: true },
                { name: "tax_label", label: "Tax label", type: "text", required: true },
                { name: "tax_rate", label: "Tax rate %", type: "number", min: 0, max: 100, step: "0.01", required: true },
                { name: "quote_validity_days", label: "Quote valid for (days)", type: "number", min: 1, required: true },
                { name: "invoice_due_days", label: "Invoice due in (days)", type: "number", min: 0, required: true },
                {
                  name: "bank_details",
                  label: "Bank / payment details",
                  type: "textarea",
                  help: "For scan-to-pay QR codes, add a real UPI ID like: UPI ID: business@bank",
                },
                { name: "quote_terms", label: "Quote terms & conditions", type: "textarea" },
              ]}
            />
          ) : (
            <div className="space-y-2 text-sm">
              <p className="font-semibold">{settings.data?.company_name}</p>
              <p className="text-muted-foreground">{settings.data?.address}</p>
              <p className="text-muted-foreground">
                {settings.data?.phone} · {settings.data?.email}
              </p>
            </div>
          )}
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="My profile" description={roles.map((r) => ROLE_LABELS[r]).join(", ")}>
            {profile && (
              <RecordForm
                record={profile}
                onSubmit={saveProfile}
                submitLabel="Save profile"
                fields={[
                  { name: "full_name", label: "Full name", type: "text", required: true, full: true },
                  { name: "job_title", label: "Job title", type: "text", full: true },
                  { name: "phone", label: "Phone", type: "tel", full: true },
                ]}
              />
            )}
          </SectionCard>
          <SectionCard title="Change password">
            <form onSubmit={changePassword} className="space-y-3">
              <div>
                <Label htmlFor="np" className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                  New password
                </Label>
                <PasswordInput id="np" value={pw} onChange={(e) => setPw(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="np2" className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                  Confirm password
                </Label>
                <PasswordInput id="np2" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              </div>
              <Button type="submit" variant="outline" className="w-full">
                Update password
              </Button>
            </form>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
