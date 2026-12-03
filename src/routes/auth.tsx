import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { CheckCircle2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BrandLogo } from "@/components/crm/brand-logo";

export const Route = createFileRoute("/auth")({
  head: () => pageHead("Sign in", "Sign in to Vision Blinds to manage your curtain and blind business."),
  component: AuthPage,
});

function AuthPage() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("signin");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && session) void navigate({ to: "/dashboard" });
  }, [loading, session, navigate]);

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) toast.error(error.message);
  };

  const signUp = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return void toast.error("Please enter your full name");
    if (password.length < 8) return void toast.error("Password must be at least 8 characters");
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: window.location.origin, data: { full_name: name.trim() } },
    });
    setBusy(false);
    if (error) return void toast.error(error.message);
    if (!data.session) setSent(`We sent a confirmation link to ${email.trim()}. Open it to activate your account.`);
  };

  const forgot = async () => {
    if (!email.trim()) return void toast.error("Enter your email first");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) return void toast.error(error.message);
    setSent(`We sent a password reset link to ${email.trim()}.`);
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-navy-gradient p-12 text-sidebar-accent-foreground lg:flex lg:flex-col">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-12 w-40 object-contain object-left" />
          <span className="text-[11px] uppercase tracking-[0.18em] text-sidebar-foreground/70">
            CRM Suite
          </span>
        </div>
        <div className="my-auto max-w-md">
          <h1 className="text-4xl font-bold leading-tight">From first enquiry to final install — in one place.</h1>
          <p className="mt-4 text-sidebar-foreground">
            Measure, quote, produce, install and invoice curtains and blinds with a CRM built for window furnishing
            businesses.
          </p>
          <ul className="mt-8 space-y-3 text-sm">
            {["Automatic quote calculations by m² and fullness", "PDF quotations and tax invoices", "Production and installation tracking", "Role-based access for your whole team"].map((t) => (
              <li key={t} className="flex items-center gap-2.5">
                <CheckCircle2 className="size-4 text-sidebar-primary" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="pointer-events-none absolute -bottom-24 -right-24 size-80 rounded-full bg-brand-gradient opacity-20 blur-3xl" />
      </div>

      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandLogo className="h-10 w-32 object-contain object-left" />
            <span className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              CRM Suite
            </span>
          </div>
          {sent ? (
            <div className="surface p-6 text-center">
              <CheckCircle2 className="mx-auto size-10 text-success" />
              <p className="mt-3 font-semibold">Check your email</p>
              <p className="mt-1 text-sm text-muted-foreground">{sent}</p>
              <Button variant="outline" className="mt-5" onClick={() => setSent(null)}>
                Back to sign in
              </Button>
            </div>
          ) : (
            <>
              <h2 className="text-2xl font-bold">{tab === "signin" ? "Welcome back" : "Create your account"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {tab === "signin" ? "Sign in to your workspace." : "New staff accounts get access once an admin assigns a role."}
              </p>

              <Tabs value={tab} onValueChange={setTab} className="mt-6">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="signin">Sign in</TabsTrigger>
                  <TabsTrigger value="signup">Create account</TabsTrigger>
                </TabsList>
                <TabsContent value="signin">
                  <form onSubmit={signIn} className="mt-4 space-y-4">
                    <div>
                      <Label htmlFor="email">Email</Label>
                      <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5" />
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        <button type="button" onClick={() => void forgot()} className="text-xs font-medium text-primary hover:underline">
                          Forgot password?
                        </button>
                      </div>
                      <PasswordInput id="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5" />
                    </div>
                    <Button type="submit" className="w-full" disabled={busy}>
                      {busy && <Loader2 className="animate-spin" />} Sign in
                    </Button>
                  </form>
                </TabsContent>
                <TabsContent value="signup">
                  <form onSubmit={signUp} className="mt-4 space-y-4">
                    <div>
                      <Label htmlFor="name">Full name</Label>
                      <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
                    </div>
                    <div>
                      <Label htmlFor="su-email">Email</Label>
                      <Input id="su-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5" />
                    </div>
                    <div>
                      <Label htmlFor="su-password">Password</Label>
                      <PasswordInput id="su-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5" />
                      <p className="mt-1 text-xs text-muted-foreground">At least 8 characters.</p>
                    </div>
                    <Button type="submit" className="w-full" disabled={busy}>
                      {busy && <Loader2 className="animate-spin" />} Create account
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
