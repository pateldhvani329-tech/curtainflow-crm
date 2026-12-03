import { useEffect } from "react";
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { Loader2, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useActiveCurrency } from "@/lib/currency";
import { AppShell } from "@/components/crm/app-shell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  const { session, loading, isStaff, profile, signOut, refresh } = useAuth();
  const [activeCurrency] = useActiveCurrency();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !session) void navigate({ to: "/auth" });
  }, [loading, session, navigate]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="surface max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning">
            <ShieldAlert />
          </div>
          <h1 className="text-xl font-bold">Waiting for access</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {profile?.is_active === false
              ? "Your account has been deactivated. Please contact your administrator."
              : "Your account is ready, but an administrator still needs to assign you a role in Staff settings."}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Signed in as {session.user.email}</p>
          <div className="mt-6 flex justify-center gap-2">
            <Button variant="outline" onClick={() => void refresh()}>
              Check again
            </Button>
            <Button
              onClick={async () => {
                await signOut();
                void navigate({ to: "/auth" });
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AppShell key={activeCurrency}>
      <Outlet />
    </AppShell>
  );
}
