import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { toast } from "sonner";
import { Bell, CheckCheck, CreditCard, Hammer, MessageSquareText, Package, ShoppingCart, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, PageHeader } from "@/components/crm/page-header";

export const Route = createFileRoute("/_app/notifications")({
  head: () => pageHead("Notifications", "Alerts for new enquiries, order updates, payments, installs and low stock."),
  component: NotificationsPage,
});

const ICONS: Record<string, { icon: typeof Bell; cls: string }> = {
  enquiry: { icon: MessageSquareText, cls: "bg-info-soft text-info" },
  order: { icon: ShoppingCart, cls: "bg-violet-soft text-violet" },
  payment: { icon: CreditCard, cls: "bg-success-soft text-success" },
  installation: { icon: Hammer, cls: "bg-warning-soft text-warning" },
  stock: { icon: Package, cls: "bg-danger-soft text-danger" },
  info: { icon: Bell, cls: "bg-primary-soft text-primary" },
};

const FALLBACK = { icon: Bell, cls: "bg-primary-soft text-primary" };

function NotificationsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("all");
  const list = useQuery({
    queryKey: ["notifications", "list"],
    queryFn: async () => {
      const { data, error } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["notifications"] });

  const markRead = async (id: string, is_read = true) => {
    const { error } = await supabase.from("notifications").update({ is_read }).eq("id", id);
    if (error) return void toast.error(error.message);
    refresh();
  };
  const markAll = async () => {
    const ids = (list.data ?? []).filter((n) => !n.is_read).map((n) => n.id);
    if (!ids.length) return;
    const { error } = await supabase.from("notifications").update({ is_read: true }).in("id", ids);
    if (error) return void toast.error(error.message);
    toast.success("All caught up");
    refresh();
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("notifications").delete().eq("id", id);
    if (error) return void toast.error(error.message);
    refresh();
  };

  const rows = (list.data ?? []).filter((n) => (tab === "unread" ? !n.is_read : true));
  const unread = (list.data ?? []).filter((n) => !n.is_read).length;

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="New enquiries, order changes, payments and stock alerts."
        actions={
          <Button variant="outline" onClick={() => void markAll()} disabled={!unread}>
            <CheckCheck /> Mark all read
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={setTab} className="mb-4">
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="unread">Unread ({unread})</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="surface divide-y overflow-hidden">
        {list.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : !rows.length ? (
          <div className="p-6">
            <EmptyState title={tab === "unread" ? "No unread notifications" : "No notifications yet"} />
          </div>
        ) : (
          rows.map((n) => {
            const meta = ICONS[n.type] ?? FALLBACK;
            const Icon = meta.icon;
            return (
              <div key={n.id} className={cn("flex items-start gap-4 p-4", !n.is_read && "bg-primary-soft/40")}>
                <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", meta.cls)}>
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold">{n.title}</p>
                    {!n.is_read && <span className="size-2 rounded-full bg-primary" />}
                  </div>
                  {n.message && <p className="mt-0.5 text-sm text-muted-foreground">{n.message}</p>}
                  <div className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{formatDistanceToNow(parseISO(n.created_at), { addSuffix: true })}</span>
                    {n.link && (
                      <Link to={n.link} onClick={() => void markRead(n.id)} className="font-semibold text-primary hover:underline">
                        Open
                      </Link>
                    )}
                    <button onClick={() => void markRead(n.id, !n.is_read)} className="font-medium hover:text-foreground">
                      Mark {n.is_read ? "unread" : "read"}
                    </button>
                  </div>
                </div>
                <Button variant="ghost" size="icon" aria-label="Delete notification" onClick={() => void remove(n.id)}>
                  <Trash2 className="text-muted-foreground" />
                </Button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
