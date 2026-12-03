import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  head: () => pageHead("Reset password", "Choose a new password for your CurtainFlow CRM account."),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return void toast.error("Password must be at least 8 characters");
    if (password !== confirm) return void toast.error("Passwords do not match");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success("Password updated");
    void navigate({ to: "/dashboard" });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <form onSubmit={submit} className="surface w-full max-w-sm space-y-4 p-6">
        <div>
          <h1 className="text-xl font-bold">Set a new password</h1>
          <p className="mt-1 text-sm text-muted-foreground">Enter and confirm your new password.</p>
        </div>
        <div>
          <Label htmlFor="pw">New password</Label>
          <PasswordInput id="pw" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5" />
        </div>
        <div>
          <Label htmlFor="pw2">Confirm password</Label>
          <PasswordInput id="pw2" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1.5" />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          Update password
        </Button>
      </form>
    </div>
  );
}
