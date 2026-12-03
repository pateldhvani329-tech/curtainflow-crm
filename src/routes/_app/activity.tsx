import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ENTITY_LABEL, useActivity } from "@/lib/activity";
import { humanize } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { pageHead } from "@/lib/seo";
import { PageHeader, EmptyState } from "@/components/crm/page-header";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_app/activity")({
  head: () => pageHead("Activity log", "See who created and changed customers, quotes, orders, invoices and more."),
  component: ActivityPage,
});

const ALL = "__all__";

function ActivityPage() {
  const q = useActivity();
  const [term, setTerm] = useState("");
  const [entity, setEntity] = useState(ALL);
  const [actor, setActor] = useState(ALL);
  const actors = useMemo(() => [...new Set((q.data ?? []).map((r) => r.actor_name))].sort(), [q.data]);
  const rows = (q.data ?? []).filter(
    (r) =>
      (entity === ALL || r.entity === entity) &&
      (actor === ALL || r.actor_name === actor) &&
      (!term || `${r.summary} ${r.action} ${r.actor_name}`.toLowerCase().includes(term.toLowerCase())),
  );
  return (
    <div>
      <PageHeader title="Activity log" description="The latest 300 changes across the CRM." />
      <div className="surface overflow-hidden">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row">
          <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search activity…" className="flex-1" />
          <Select value={entity} onValueChange={setEntity}>
            <SelectTrigger className="lg:w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All records</SelectItem>
              {Object.entries(ENTITY_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={actor} onValueChange={setActor}>
            <SelectTrigger className="lg:w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All people</SelectItem>
              {actors.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {q.isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : rows.length === 0 ? (
          <div className="p-6"><EmptyState title="No activity found" /></div>
        ) : (
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span>
                  <span className="font-semibold">{ENTITY_LABEL[r.entity] ?? humanize(r.entity)}</span>{" "}
                  <span className="text-muted-foreground">{r.summary ?? ""}</span> — <span>{humanize(r.action)}</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {r.actor_name} · {fmtDate(r.created_at, "d MMM yyyy, h:mm a")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
