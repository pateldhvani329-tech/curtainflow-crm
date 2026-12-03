import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO, startOfMonth, subMonths } from "date-fns";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CalendarDays,
  DollarSign,
  Hammer,
  Plus,
  Receipt,
  Ruler,
  ShoppingCart,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { humanize } from "@/lib/constants";
import { compactMoney, fmtDate, money, todayISO } from "@/lib/format";
import { calculateExecutiveMetrics } from "@/lib/dashboard-metrics";
import { convertFromINR, useActiveCurrency } from "@/lib/currency";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/crm/status-badge";
import { EmptyState, SectionCard, StatCard } from "@/components/crm/page-header";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => pageHead("Dashboard", "Executive overview, revenue, schedule and order pipeline."),
  component: Dashboard,
});

const QUERY_PAGE_SIZE = 1000;

type PagedResponse<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedResponse<T>>,
): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; ; from += QUERY_PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + QUERY_PAGE_SIZE - 1);
    if (error) throw error;
    if (!data) throw new Error("Supabase returned no rows for a dashboard query.");
    rows.push(...data);
    if (data.length < QUERY_PAGE_SIZE) return rows;
  }
}

function Dashboard() {
  const queryClient = useQueryClient();
  const [currency] = useActiveCurrency();
  const today = todayISO();
  const revenueSince = format(startOfMonth(subMonths(parseISO(today), 5)), "yyyy-MM-dd");

  const dashboardQuery = useQuery({
    queryKey: ["dashboard", "executive", today],
    queryFn: async () => {
      const [invoices, payments, orders, installs, measures] = await Promise.all([
        fetchAllPages((from, to) =>
          supabase
            .from("invoices")
            .select("total, amount_paid, status, due_date")
            .order("id")
            .range(from, to),
        ),
        fetchAllPages((from, to) =>
          supabase
            .from("payments")
            .select("amount, paid_on, kind")
            .gte("paid_on", revenueSince)
            .lte("paid_on", today)
            .in("kind", ["payment", "refund"])
            .order("id")
            .range(from, to),
        ),
        fetchAllPages((from, to) =>
          supabase.from("orders").select("status").order("id").range(from, to),
        ),
        fetchAllPages((from, to) =>
          supabase
            .from("installations")
            .select(
              "id, scheduled_date, time_slot, status, order:orders(order_number, customer:customers(full_name, phone))",
            )
            .eq("scheduled_date", today)
            .neq("status", "cancelled")
            .order("id")
            .range(from, to),
        ),
        fetchAllPages((from, to) =>
          supabase
            .from("measurements")
            .select("id, room, status, customer:customers(full_name, phone, address)")
            .eq("scheduled_date", today)
            .neq("status", "cancelled")
            .order("id")
            .range(from, to),
        ),
      ]);

      return {
        metrics: calculateExecutiveMetrics({
          today,
          invoices,
          payments,
          orders,
        }),
        schedule: {
          installs,
          measures,
        },
      };
    },
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const refreshDashboard = () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    };
    const channel = supabase
      .channel("executive-dashboard-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "invoices" }, refreshDashboard)
      .on("postgres_changes", { event: "*", schema: "public", table: "payments" }, refreshDashboard)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refreshDashboard)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "installations" },
        refreshDashboard,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "measurements" },
        refreshDashboard,
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error(`Executive dashboard realtime subscription ${status.toLowerCase()}`);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  if (dashboardQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      </div>
    );
  }

  const loadError = dashboardQuery.error;
  if (loadError || !dashboardQuery.data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Executive Dashboard</h1>
        <EmptyState
          title="Unable to load dashboard data"
          description={
            loadError instanceof Error ? loadError.message : "Dashboard data is unavailable."
          }
        />
        <Button
          variant="outline"
          onClick={() => {
            void dashboardQuery.refetch();
          }}
        >
          Retry
        </Button>
      </div>
    );
  }

  const { metrics: m, schedule: scheduleData } = dashboardQuery.data;
  const currentMonthRevenue = convertFromINR(m.currentMonthRevenue, currency);
  const lastMonthRevenue = convertFromINR(m.lastMonthRevenue, currency);
  const totalOutstanding = convertFromINR(m.totalOutstanding, currency);
  const totalOverdue = convertFromINR(m.totalOverdue, currency);
  const revenueChart = m.revenueChart.map((month) => ({
    ...month,
    revenue: convertFromINR(month.revenue, currency),
  }));
  const appointmentCount = scheduleData.installs.length + scheduleData.measures.length;
  const hasOverdue = totalOverdue > 0;

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Executive Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Today is {fmtDate(today, "EEEE, d MMMM yyyy")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link to="/quotations">
              <Plus className="mr-1.5 size-3.5" /> New Quote
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/enquiries">
              <Plus className="mr-1.5 size-3.5" /> New Lead
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/orders">
              <ShoppingCart className="mr-1.5 size-3.5" /> View Orders
            </Link>
          </Button>
        </div>
      </div>

      {/* Overdue Invoices Alert */}
      {hasOverdue && (
        <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-5 shrink-0" />
            <span>
              You have <strong>{money(totalOverdue, currency)}</strong> in overdue invoices
              requiring attention.
            </span>
          </div>
          <Button size="sm" variant="destructive" asChild>
            <Link to="/invoices">Review Invoices</Link>
          </Button>
        </div>
      )}

      {/* Top Financial Stat Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="This Month Revenue"
          value={money(currentMonthRevenue, currency)}
          icon={<DollarSign className="size-4 text-emerald-600" />}
          accent="success"
          hint={`Last month: ${money(lastMonthRevenue, currency)}`}
        />

        <StatCard
          label="Outstanding Receivables"
          value={money(totalOutstanding, currency)}
          icon={<Receipt className="size-4 text-primary" />}
          accent="primary"
          hint={`Overdue: ${money(totalOverdue, currency)}`}
        />

        <StatCard
          label="Active Orders"
          value={m.activeOrders.toString()}
          icon={<ShoppingCart className="size-4 text-violet-600" />}
          accent="violet"
          hint="In production / install"
        />

        <StatCard
          label="Today's Schedule"
          value={appointmentCount.toString()}
          icon={<CalendarDays className="size-4 text-amber-600" />}
          accent="warning"
          hint={`${scheduleData.measures.length} measures · ${scheduleData.installs.length} installs`}
        />
      </div>

      {/* Charts & Operations Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Revenue Trend Chart */}
        <div className="lg:col-span-2">
          <SectionCard title={`6-Month Revenue Trend (${currency})`}>
            <div className="h-72 w-full pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueChart}>
                  <defs>
                    <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="month" className="text-xs" />
                  <YAxis
                    tickFormatter={(value) => compactMoney(Number(value), currency)}
                    className="text-xs"
                  />
                  <Tooltip formatter={(value) => [money(Number(value), currency), "Revenue"]} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="var(--chart-1)"
                    fillOpacity={1}
                    fill="url(#colorRev)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        {/* Today's Appointments */}
        <div>
          <SectionCard title="Today's Appointments">
            {appointmentCount === 0 ? (
              <p className="text-sm text-muted-foreground">No appointments scheduled for today.</p>
            ) : (
              <div className="space-y-3">
                {scheduleData.measures.map((ms) => (
                  <div
                    key={ms.id}
                    className="flex items-center justify-between rounded-lg border p-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                        <Ruler className="size-3.5 text-primary" /> Measurement
                      </span>
                      <p className="text-muted-foreground">
                        {ms.customer?.full_name ?? "Customer"} · {ms.room}
                      </p>
                    </div>
                    <StatusBadge value={ms.status} />
                  </div>
                ))}

                {scheduleData.installs.map((ins) => (
                  <div
                    key={ins.id}
                    className="flex items-center justify-between rounded-lg border p-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                        <Hammer className="size-3.5 text-amber-600" /> Install (
                        {humanize(ins.time_slot)})
                      </span>
                      <p className="text-muted-foreground">
                        {ins.order?.customer?.full_name ?? "Customer"}
                      </p>
                    </div>
                    <StatusBadge value={ins.status} />
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
