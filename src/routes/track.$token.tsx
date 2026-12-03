import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Calendar, CheckCircle2, Clock, Send, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ORDER_FLOW, humanize } from "@/lib/constants";
import { fmtDate, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/crm/brand-logo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/track/$token")({
  head: () => ({
    meta: [
      { title: "Track Your Order · CurtainFlow" },
      { name: "description", content: "Track the live progress of your custom curtains and blinds order." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: CustomerTrackingPage,
});

function CustomerTrackingPage() {
  const { token } = Route.useParams();
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["public-order-track", token],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_public_order_status", {
        _token: token,
      });
      if (error) throw error;
      return data;
    },
  });

  const sendNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSending(true);
    const { error } = await (supabase.rpc as any)("send_customer_portal_note", {
      _token: token,
      _note: note,
    });
    setSending(false);

    if (error) return toast.error(error.message);
    toast.success("Message sent to our team!");
    setNote("");
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (error || !data || !data.order) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h2 className="text-xl font-bold">Order Not Found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          This tracking link may have expired or is invalid. Please check the link sent in your email or SMS.
        </p>
      </div>
    );
  }

  const { order, customer, company, items, installations } = data;
  const flow = ORDER_FLOW;
  const currentIdx = flow.indexOf(order.status as any);

  return (
    <div className="min-h-screen bg-muted/20 py-10 px-4">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Header Banner */}
        <div className="flex items-center justify-between rounded-xl border bg-card p-6 shadow-sm">
          <div>
            <div className="flex min-w-0 items-center gap-2 text-primary">
              <BrandLogo className="h-8 w-20 shrink-0 object-contain object-left" />
              <span className="min-w-0 truncate text-base font-bold sm:text-lg">
                {company?.company_name || "A One Curtains and Blinds"}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Order {order.order_number}</h1>
            <p className="text-sm text-muted-foreground">Hello {customer?.full_name}, track your order progress below.</p>
          </div>
          <div className="text-right">
            <span className="inline-block rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {humanize(order.status)}
            </span>
          </div>
        </div>

        {/* Live Progress Bar */}
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground mb-4">Production & Delivery Status</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {flow.map((st, i) => {
              const isDone = i < currentIdx;
              const isCurrent = i === currentIdx;
              return (
                <div
                  key={st}
                  className={cn(
                    "rounded-lg border p-3 text-center text-xs transition-colors",
                    isCurrent && "border-primary bg-primary/10 font-bold text-primary",
                    isDone && "bg-muted text-muted-foreground",
                    !isCurrent && !isDone && "text-muted-foreground opacity-50"
                  )}
                >
                  <div className="mb-1 flex justify-center">
                    {isDone ? (
                      <CheckCircle2 className="size-4 text-emerald-600" />
                    ) : (
                      <span className="size-4 rounded-full border text-[10px] leading-4">{i + 1}</span>
                    )}
                  </div>
                  {humanize(st)}
                </div>
              );
            })}
          </div>

          {order.expected_date && (
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Estimated Completion / Delivery: <strong className="text-foreground">{fmtDate(order.expected_date)}</strong>
            </p>
          )}
        </div>

        {/* Scheduled Installation Card */}
        {installations && installations.length > 0 && (
          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Calendar className="size-4 text-primary" />
              <span>Scheduled Installation</span>
            </div>
            <div className="mt-3 divide-y text-sm">
              {installations.map((inst: any, idx: number) => (
                <div key={idx} className="flex justify-between py-2">
                  <span>{fmtDate(inst.scheduled_date, "EEEE, d MMMM yyyy")} ({humanize(inst.time_slot)})</span>
                  <span className="font-medium text-primary">{humanize(inst.status)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Items List */}
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <h2 className="text-sm font-semibold mb-3">Custom Ordered Items ({items?.length || 0})</h2>
          <div className="divide-y text-sm">
            {(items || []).map((it: any, i: number) => (
              <div key={i} className="py-2.5 flex justify-between">
                <div>
                  <p className="font-medium">{it.room_name || "Custom Item"}</p>
                  <p className="text-xs text-muted-foreground">{it.description}</p>
                  {it.width_mm && it.drop_mm && (
                    <p className="text-xs text-muted-foreground">{it.width_mm}mm W × {it.drop_mm}mm D</p>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">Qty: {it.quantity}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Send message to team */}
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <h2 className="text-sm font-semibold mb-1">Have a question or delivery instruction?</h2>
          <p className="text-xs text-muted-foreground mb-3">Send a direct message to our project management team.</p>
          <form onSubmit={sendNote} className="space-y-3">
            <Textarea
              rows={2}
              placeholder="e.g. Please call before arriving or use the side gate entrance..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button size="sm" type="submit" disabled={sending || !note.trim()}>
              <Send className="mr-1.5 size-3.5" /> {sending ? "Sending..." : "Send Note"}
            </Button>
          </form>
        </div>

        {/* Company Contact Footer */}
        <div className="text-center text-xs text-muted-foreground space-y-1 pt-4">
          <p>{company?.company_name || "A One Curtains & Blinds"}</p>
          <p>Phone: {company?.phone || "Contact us"} · Email: {company?.email || ""}</p>
        </div>
      </div>
    </div>
  );
}
