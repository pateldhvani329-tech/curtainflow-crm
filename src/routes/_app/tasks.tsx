import { createFileRoute } from "@tanstack/react-router";
import { InlineSelect, ResourcePage, type ResourceConfig } from "@/components/crm/resource-page";
import { StatusBadge } from "@/components/crm/status-badge";
import { PRIORITIES, TASK_STATUSES, WRITE_ROLES } from "@/lib/constants";
import { daysFromToday, fmtDate, todayISO } from "@/lib/format";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/tasks")({
  head: () => pageHead("Tasks", "Assign and track to-dos for your team with due dates and priorities."),
  component: () => <ResourcePage config={config} />,
});

const config: ResourceConfig = {
  table: "tasks",
  select: "*, assignee:staff_members!tasks_assigned_staff_id_fkey(full_name), legacy_assignee:profiles!tasks_assigned_to_fkey(full_name), customer:customers(full_name), order:orders(order_number)",
  title: "Tasks",
  description: "To-dos and follow-ups assigned to your team.",
  singular: "Task",
  orderBy: { column: "due_date", ascending: true },
  writeRoles: WRITE_ROLES.tasks,
  search: (r) => `${r.title} ${r.description ?? ""} ${r.assignee?.full_name ?? ""} ${r.customer?.full_name ?? ""}`,
  filters: [
    { key: "status", label: "Statuses", options: TASK_STATUSES },
    { key: "priority", label: "Priorities", options: PRIORITIES },
  ],
  columns: [
    {
      key: "title",
      label: "Task",
      render: (r) => (
        <span className="block">
          <span className={`block font-semibold ${r.status === "done" ? "text-muted-foreground line-through" : ""}`}>{r.title}</span>
          <span className="text-xs text-muted-foreground">
            {[r.customer?.full_name, r.order?.order_number].filter(Boolean).join(" · ") || r.description || ""}
          </span>
        </span>
      ),
      csv: (r) => r.title,
    },
    {
      key: "due_date",
      label: "Due",
      sort: (r) => r.due_date ?? "9999",
      render: (r) => {
        const d = daysFromToday(r.due_date);
        if (d === null) return "—";
        const open = r.status !== "done";
        return (
          <span className={open && d < 0 ? "font-semibold text-danger" : open && d === 0 ? "font-semibold text-warning" : ""}>
            {fmtDate(r.due_date)}
          </span>
        );
      },
    },
    { key: "priority", label: "Priority", render: (r) => <StatusBadge value={r.priority} /> },
    { key: "assigned_staff_id", label: "Assigned", sort: (r) => r.assignee?.full_name ?? r.legacy_assignee?.full_name ?? "", render: (r) => r.assignee?.full_name ?? r.legacy_assignee?.full_name ?? "—" },
    { key: "status", label: "Status", render: (r, ctx) => <InlineSelect value={r.status} options={TASK_STATUSES} ctx={ctx} field="status" /> },
  ],
  fields: [
    {
  name: "title",
  label: "Task",
  type: "select",
  options: [
    { value: "New Customer Follow-up", label: "New Customer Follow-up" },
    { value: "Enquiry Follow-up", label: "Enquiry Follow-up" },
    { value: "Site Visit", label: "Site Visit" },
    { value: "Window Measurement", label: "Window Measurement" },
    { value: "Fabric Selection", label: "Fabric Selection" },
    { value: "Product Selection", label: "Product Selection" },
    { value: "Quotation Preparation", label: "Quotation Preparation" },
    { value: "Quotation Follow-up", label: "Quotation Follow-up" },
    { value: "Customer Approval", label: "Customer Approval" },
    { value: "Order Confirmation", label: "Order Confirmation" },
    { value: "Fabric Purchase", label: "Fabric Purchase" },
    { value: "Fabric Cutting", label: "Fabric Cutting" },
    { value: "Stitching", label: "Stitching" },
    { value: "Quality Check", label: "Quality Check" },
    { value: "Ready for Delivery", label: "Ready for Delivery" },
    { value: "Installation", label: "Installation" },
    { value: "Payment Collection", label: "Payment Collection" },
    { value: "Invoice Generation", label: "Invoice Generation" },
    { value: "Customer Feedback", label: "Customer Feedback" },
    { value: "Other", label: "Other" },
  ],
  required: true,
  full: true,
},
    { name: "due_date", label: "Due date", type: "date", defaultValue: () => todayISO() },
    { name: "priority", label: "Priority", type: "select", options: PRIORITIES, required: true, defaultValue: "medium" },
    { name: "assigned_staff_id", legacyProfileField: "assigned_to", label: "Assigned to", type: "select", lookup: "staff" },
    { name: "status", label: "Status", type: "select", options: TASK_STATUSES, required: true, defaultValue: "todo" },
    { name: "customer_id", label: "Customer", type: "select", lookup: "customers" },
    { name: "order_id", label: "Order / job", type: "select", lookup: "orders" },
    { name: "description", label: "Details", type: "textarea" },
  ],
  emptyHint: "Create a task and assign it to a team member.",
};
