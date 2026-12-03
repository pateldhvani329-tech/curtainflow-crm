import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, isSameMonth, isToday } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLookup } from "@/lib/lookups";
import { humanize } from "@/lib/constants";
import { pageHead } from "@/lib/seo";
import { KIND_META, groupByDate, iso, shiftAnchor, visibleDays, type EventKind, type ScheduleEvent, type ScheduleView } from "@/lib/schedule";
import { PageHeader, EmptyState } from "@/components/crm/page-header";
import { StatusBadge } from "@/components/crm/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { staffDb } from "@/lib/staff-data";

export const Route = createFileRoute("/_app/schedule")({
  head: () => pageHead("Schedule", "Calendar of measurements, installations, tasks, follow-ups and supplier deliveries."),
  component: SchedulePage,
});

const ALL = "__all";
const KINDS = Object.keys(KIND_META) as EventKind[];

type ScheduledCustomer = { full_name: string; suburb: string | null } | null;
type ScheduledMeasurement = {
  id: string;
  scheduled_date: string | null;
  room: string;
  status: string;
  measured_staff_id: string | null;
  measured_by: string | null;
  customer_id: string;
  customer: ScheduledCustomer;
};
type ScheduledInstallation = {
  id: string;
  scheduled_date: string;
  time_slot: string;
  status: string;
  installer_staff_id: string | null;
  installer_id: string | null;
  order: {
    id: string;
    order_number: string;
    customer: ScheduledCustomer;
  } | null;
};
type ScheduledTask = {
  id: string;
  title: string;
  due_date: string | null;
  status: string;
  priority: string;
  assigned_staff_id: string | null;
  assigned_to: string | null;
};
type ScheduledEnquiry = {
  id: string;
  enquiry_number: string;
  follow_up_date: string | null;
  status: string;
  assigned_staff_id: string | null;
  assigned_to: string | null;
  customer_id: string;
  customer: { full_name: string } | null;
};

function useEvents(from: string, to: string) {
  return useQuery({
    queryKey: ["schedule", from, to],
    queryFn: async (): Promise<ScheduleEvent[]> => {
      const [ms, ins, tasks, enqs, pos] = await Promise.all([
        staffDb
          .from("measurements")
          .select("id, scheduled_date, room, status, measured_staff_id, measured_by, customer_id, customer:customers(full_name, suburb)")
          .gte("scheduled_date", from)
          .lte("scheduled_date", to)
          .neq("status", "cancelled"),
        staffDb
          .from("installations")
          .select("id, scheduled_date, time_slot, status, installer_staff_id, installer_id, order:orders(id, order_number, customer:customers(full_name, suburb))")
          .gte("scheduled_date", from)
          .lte("scheduled_date", to)
          .neq("status", "cancelled"),
        staffDb.from("tasks").select("id, title, due_date, status, priority, assigned_staff_id, assigned_to").gte("due_date", from).lte("due_date", to).neq("status", "done"),
        staffDb
          .from("enquiries")
          .select("id, enquiry_number, follow_up_date, status, assigned_staff_id, assigned_to, customer_id, customer:customers(full_name)")
          .gte("follow_up_date", from)
          .lte("follow_up_date", to)
          .not("status", "in", "(won,lost)"),
        supabase
          .from("purchase_orders")
          .select("id, po_number, expected_date, status, supplier:suppliers(name)")
          .gte("expected_date", from)
          .lte("expected_date", to)
          .in("status", ["draft", "ordered", "partially_received"]),
      ]);
      const err = ms.error ?? ins.error ?? tasks.error ?? enqs.error ?? pos.error;
      if (err) throw err;
      const measurementRows = (ms.data ?? []) as ScheduledMeasurement[];
      const installationRows = (ins.data ?? []) as ScheduledInstallation[];
      const taskRows = (tasks.data ?? []) as ScheduledTask[];
      const enquiryRows = (enqs.data ?? []) as ScheduledEnquiry[];

      // One measurement visit per customer per day, however many windows.
      const visits = new Map<string, ScheduleEvent & { rooms: string[]; suburb: string | null }>();
      for (const m of measurementRows) {
        if (!m.scheduled_date) continue;
        const key = `${m.customer_id}-${m.scheduled_date}`;
        const v = visits.get(key);
        if (v) {
          if (!v.rooms.includes(m.room)) v.rooms.push(m.room);
          continue;
        }
        visits.set(key, {
          id: `m-${key}`,
          kind: "measurement",
          date: m.scheduled_date,
          title: `Measure · ${m.customer?.full_name ?? "Customer"}`,
          status: m.status,
          staffId: m.measured_staff_id ?? m.measured_by,
          rooms: [m.room],
          suburb: m.customer?.suburb ?? null,
          link: { to: "/customers/$customerId", params: { customerId: m.customer_id } },
        });
      }
      const measurements = [...visits.values()].map(({ rooms, suburb, ...e }) => ({
        ...e,
        subtitle: [rooms.join(", "), suburb].filter(Boolean).join(" · "),
      }));

      return [
        ...measurements,
        ...installationRows.map((i) => ({
          id: `i-${i.id}`,
          kind: "installation" as const,
          date: i.scheduled_date,
          title: `Install · ${i.order?.customer?.full_name ?? "Customer"}`,
          subtitle: [i.order?.order_number, humanize(i.time_slot), i.order?.customer?.suburb].filter(Boolean).join(" · "),
          status: i.status,
          staffId: i.installer_staff_id ?? i.installer_id,
          link: i.order ? { to: "/orders/$orderId", params: { orderId: i.order.id } } : { to: "/installations" },
        })),
        ...taskRows.map((t) => ({
          id: `t-${t.id}`,
          kind: "task" as const,
          date: t.due_date as string,
          title: t.title,
          subtitle: `${humanize(t.priority)} priority`,
          status: t.status,
          staffId: t.assigned_staff_id ?? t.assigned_to,
          link: { to: "/tasks" },
        })),
        ...enquiryRows.map((e) => ({
          id: `e-${e.id}`,
          kind: "follow_up" as const,
          date: e.follow_up_date as string,
          title: `Follow up · ${e.customer?.full_name ?? "Customer"}`,
          subtitle: e.enquiry_number,
          status: e.status,
          staffId: e.assigned_staff_id ?? e.assigned_to,
          link: { to: "/customers/$customerId", params: { customerId: e.customer_id } },
        })),
        ...(pos.data ?? []).map((p) => ({
          id: `p-${p.id}`,
          kind: "delivery" as const,
          date: p.expected_date as string,
          title: `Delivery · ${p.supplier?.name ?? "Supplier"}`,
          subtitle: p.po_number,
          status: p.status,
          link: { to: "/purchase-orders/$poId", params: { poId: p.id } },
        })),
      ];
    },
  });
}

function EventChip({ e, compact, staff }: { e: ScheduleEvent; compact?: boolean; staff: Map<string, string> }) {
  const meta = KIND_META[e.kind];
  return (
    <Link
      to={e.link.to as never}
      params={e.link.params as never}
      className={cn("block rounded-md border px-2 py-1 text-left transition-opacity hover:opacity-80", meta.tone, compact ? "text-[11px]" : "text-sm")}
      title={`${meta.label}: ${e.title}`}
    >
      <span className="block truncate font-semibold">{e.title}</span>
      {!compact && (
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs opacity-80">
          <span>{meta.label}</span>
          {e.subtitle && <span className="truncate">{e.subtitle}</span>}
          {e.staffId && staff.get(e.staffId) && <span>· {staff.get(e.staffId)}</span>}
        </span>
      )}
    </Link>
  );
}

function SchedulePage() {
  const [view, setView] = useState<ScheduleView>("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const [staffFilter, setStaffFilter] = useState(ALL);
  const [hidden, setHidden] = useState<EventKind[]>([]);
  const staffQ = useLookup("staff");
  const staff = useMemo(() => new Map((staffQ.data ?? []).map((s) => [s.value, s.label])), [staffQ.data]);

  const days = visibleDays(view, anchor);
  const from = iso(days[0]!);
  const to = iso(days[days.length - 1]!);
  const q = useEvents(from, to);

  const byDate = useMemo(() => {
    const list = (q.data ?? []).filter(
      (e) => !hidden.includes(e.kind) && (staffFilter === ALL || e.staffId === staffFilter),
    );
    return groupByDate(list);
  }, [q.data, hidden, staffFilter]);

  const title =
    view === "month"
      ? format(anchor, "MMMM yyyy")
      : view === "week"
        ? `${format(days[0]!, "d MMM")} – ${format(days[6]!, "d MMM yyyy")}`
        : format(anchor, "EEEE, d MMMM yyyy");

  const openDay = (d: Date) => {
    setAnchor(d);
    setView("day");
  };

  return (
    <div>
      <PageHeader
        title="Schedule"
        description="Measurements, installations, tasks, follow-ups and supplier deliveries in one calendar."
        actions={
          <div className="flex rounded-lg border bg-card p-0.5">
            {(["month", "week", "day"] as const).map((v) => (
              <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} onClick={() => setView(v)} className="capitalize">
                {v}
              </Button>
            ))}
          </div>
        }
      />

      <div className="surface overflow-hidden">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Previous" onClick={() => setAnchor((a) => shiftAnchor(view, a, -1))}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setAnchor(new Date())}>
              Today
            </Button>
            <Button variant="outline" size="icon" aria-label="Next" onClick={() => setAnchor((a) => shiftAnchor(view, a, 1))}>
              <ChevronRight />
            </Button>
            <h2 className="ml-1 min-w-0 break-words text-base font-bold sm:ml-2 sm:text-lg">{title}</h2>
          </div>
          <div className="flex flex-1 flex-wrap items-center gap-1.5 lg:justify-end">
            {KINDS.map((k) => {
              const off = hidden.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setHidden((h) => (off ? h.filter((x) => x !== k) : [...h, k]))}
                  className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold transition-opacity", KIND_META[k].tone, off && "opacity-35 line-through")}
                >
                  {KIND_META[k].label}
                </button>
              );
            })}
            <Select value={staffFilter} onValueChange={setStaffFilter}>
              <SelectTrigger className="h-8 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All staff</SelectItem>
                {(staffQ.data ?? []).filter((s) => s.isActive).map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {q.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-96" />
          </div>
        ) : q.error ? (
          <div className="p-6">
            <EmptyState title="Couldn't load the schedule" description={(q.error as Error).message} />
          </div>
        ) : view === "day" ? (
          <DayView events={byDate.get(iso(anchor)) ?? []} staff={staff} />
        ) : (
          <div className="max-w-full overflow-x-auto overscroll-x-contain">
            <div className="min-w-[700px]">
              <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {days.slice(0, 7).map((d) => (
                  <div key={iso(d)} className="py-2">
                    {format(d, "EEE")}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
              {days.map((d) => {
                const list = byDate.get(iso(d)) ?? [];
                const max = view === "month" ? 3 : 50;
                const faded = view === "month" && !isSameMonth(d, anchor);
                return (
                  <div
                    key={iso(d)}
                    className={cn(
                      "min-w-0 border-b border-r p-1.5",
                      view === "month" ? "min-h-28" : "min-h-80",
                      faded && "bg-muted/30",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => openDay(d)}
                      className={cn(
                        "mb-1 flex size-7 items-center justify-center rounded-full text-xs font-semibold hover:bg-muted",
                        isToday(d) && "bg-primary text-primary-foreground hover:bg-primary",
                        faded && "text-muted-foreground",
                      )}
                      aria-label={`Open ${format(d, "d MMMM")}`}
                    >
                      {format(d, "d")}
                    </button>
                    <div className="space-y-1">
                      {list.slice(0, max).map((e) => (
                        <EventChip key={e.id} e={e} compact staff={staff} />
                      ))}
                      {list.length > max && (
                        <button type="button" onClick={() => openDay(d)} className="px-1 text-[11px] font-semibold text-primary hover:underline">
                          +{list.length - max} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DayView({ events, staff }: { events: ScheduleEvent[]; staff: Map<string, string> }) {
  if (!events.length) {
    return (
      <div className="p-6">
        <EmptyState title="Nothing scheduled" description="No appointments, tasks or deliveries on this day." />
      </div>
    );
  }
  return (
    <ul className="divide-y">
      {KINDS.flatMap((k) => events.filter((e) => e.kind === k)).map((e) => (
        <li key={e.id} className="flex items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <EventChip e={e} staff={staff} />
          </div>
          {e.status && <StatusBadge value={e.status} />}
        </li>
      ))}
    </ul>
  );
}
