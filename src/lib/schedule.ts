import { addDays, eachDayOfInterval, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from "date-fns";

export type ScheduleView = "month" | "week" | "day";
export type EventKind = "measurement" | "installation" | "task" | "follow_up" | "delivery";

export type ScheduleEvent = {
  id: string;
  kind: EventKind;
  date: string; // yyyy-MM-dd
  title: string;
  subtitle?: string;
  status?: string | null;
  staffId?: string | null;
  staffName?: string | null;
  link: { to: string; params?: Record<string, string> };
};

export const KIND_META: Record<EventKind, { label: string; tone: string }> = {
  measurement: { label: "Measurement", tone: "bg-info-soft text-info border-info/30" },
  installation: { label: "Installation", tone: "bg-primary-soft text-accent-foreground border-primary/30" },
  task: { label: "Task", tone: "bg-violet-soft text-violet border-violet/30" },
  follow_up: { label: "Follow-up", tone: "bg-warning-soft text-warning border-warning/30" },
  delivery: { label: "Supplier delivery", tone: "bg-success-soft text-success border-success/30" },
};

const WEEK = { weekStartsOn: 1 as const };

/** Visible days for a view, weeks start on Monday (Australian convention). */
export function visibleDays(view: ScheduleView, anchor: Date): Date[] {
  if (view === "day") return [anchor];
  if (view === "week") return eachDayOfInterval({ start: startOfWeek(anchor, WEEK), end: endOfWeek(anchor, WEEK) });
  return eachDayOfInterval({ start: startOfWeek(startOfMonth(anchor), WEEK), end: endOfWeek(endOfMonth(anchor), WEEK) });
}

export function shiftAnchor(view: ScheduleView, anchor: Date, dir: 1 | -1) {
  if (view === "day") return addDays(anchor, dir);
  if (view === "week") return addDays(anchor, 7 * dir);
  const d = new Date(anchor);
  d.setDate(1);
  d.setMonth(d.getMonth() + dir);
  return d;
}

export const iso = (d: Date) => format(d, "yyyy-MM-dd");

export function groupByDate(events: ScheduleEvent[]) {
  const map = new Map<string, ScheduleEvent[]>();
  for (const e of events) {
    const list = map.get(e.date) ?? [];
    list.push(e);
    map.set(e.date, list);
  }
  return map;
}
