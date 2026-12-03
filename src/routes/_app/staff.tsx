import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Info, Pencil, Search, ShieldCheck, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { ALL_ROLES, ROLE_LABELS, WRITE_ROLES, type AppRole } from "@/lib/constants";
import { fmtDate, initials } from "@/lib/format";
import { pageHead } from "@/lib/seo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader, SectionCard } from "@/components/crm/page-header";
import { StatusBadge } from "@/components/crm/status-badge";
import { RecordForm, type FieldDef, type Payload } from "@/components/crm/record-form";
import { fetchStaffMembers, staffDb, type StaffMember } from "@/lib/staff-data";
import { isValidPhoneNumber, sanitizePhoneNumber } from "@/lib/phone";

export const Route = createFileRoute("/_app/staff")({
  head: () => pageHead("Staff", "Manage team members, roles and access permissions."),
  component: StaffPage,
});

const ROLE_HELP: Record<AppRole, string> = {
  admin: "Full access, manages staff and settings",
  manager: "Full access to all modules, can delete",
  sales: "Customers, enquiries, measures, quotes, orders, installs",
  measurer: "Measurements",
  production: "Products, suppliers, production, orders",
  installer: "Installations and order status",
  accounts: "Invoices and payments",
};

const PRIMARY_ADMIN_EMAIL = "pateldhvani329@gmail.com";
type StaffRole = Exclude<AppRole, "admin">;
const STAFF_ROLES: StaffRole[] = ["manager", "sales", "measurer", "production", "installer", "accounts"];
const isStaffRole = (role: string | null | undefined): role is StaffRole =>
  role !== "admin" && STAFF_ROLES.includes(role as StaffRole);
const ADD_STAFF_FIELDS: FieldDef[] = [
  { name: "full_name", label: "Full name", type: "text", required: true, full: true },
  { name: "mobile", label: "Mobile", type: "tel" },
  { name: "job_title", label: "Job title", type: "text" },
  {
    name: "role",
    label: "Staff role",
    type: "select",
    options: STAFF_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] })),
    required: true,
    defaultValue: "sales",
  },
];

type StaffRow = StaffMember & {
  email: string | null;
  accountActive: boolean | null;
  roles: AppRole[];
};

function StaffPage() {
  const { can, user, refresh } = useAuth();
  const isAdmin = can(["admin"]);
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [viewing, setViewing] = useState<StaffRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [draftRoles, setDraftRoles] = useState<AppRole[]>([]);
  const [draft, setDraft] = useState({
    full_name: "",
    mobile: "",
    job_title: "",
    role: "sales",
  });
  const [saving, setSaving] = useState(false);
  const [mobileError, setMobileError] = useState<string | null>(null);
  const invalidateStaffOptions = () => {
    void qc.invalidateQueries({ queryKey: ["lookup", "staff"] });
  };

  const staff = useQuery({
    queryKey: ["staff"],
    queryFn: async () => {
      const [members, roles] = await Promise.all([
        fetchStaffMembers(),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      if (roles.error) throw roles.error;
      return members.map((member) => ({
        ...member,
        email: member.profile?.email ?? null,
        accountActive: member.profile?.is_active ?? null,
        roles: (roles.data ?? [])
          .filter((entry) => entry.user_id === member.profile_id)
          .map((entry) => entry.role),
      })) as StaffRow[];
    },
  });

  const rows = useMemo(() => {
    const t = q.toLowerCase();
    return (staff.data ?? []).filter((s) =>
      `${s.full_name} ${s.email ?? ""} ${s.mobile ?? ""} ${s.job_title ?? ""} ${s.role ?? ""}`
        .toLowerCase()
        .includes(t),
    );
  }, [staff.data, q]);

  const open = (s: StaffRow) => {
    setEditing(s);
    setDraftRoles(s.roles);
    setDraft({
      full_name: s.full_name,
      mobile: sanitizePhoneNumber(s.mobile ?? ""),
      job_title: s.job_title ?? "",
      role: isStaffRole(s.role) ? s.role : "sales",
    });
    setMobileError(null);
  };

  const save = async () => {
    if (!editing) return;
    if (!draft.full_name.trim()) return void toast.error("Name is required");
    if (!isStaffRole(draft.role)) {
      return void toast.error("Select a valid staff role");
    }
    if (draft.mobile && !isValidPhoneNumber(draft.mobile)) {
      setMobileError("Enter a valid 10-digit phone number");
      return;
    }
    const isPrimaryAdmin = editing.email?.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
    if (editing.profile_id && draftRoles.includes("admin") !== isPrimaryAdmin)
      return void toast.error(`Only ${PRIMARY_ADMIN_EMAIL} can keep the Admin role`);
    if (
      editing.profile_id === user?.id &&
      editing.roles.includes("admin") &&
      !draftRoles.includes("admin")
    )
      return void toast.error("You can't remove your own admin role");
    setSaving(true);
    const memberResult = await staffDb
      .from("staff_members")
      .update({
        full_name: draft.full_name.trim(),
        mobile: draft.mobile.trim() || null,
        job_title: draft.job_title.trim() || null,
        role: draft.role,
      })
      .eq("id", editing.id);

    if (memberResult.error) {
      setSaving(false);
      return void toast.error(memberResult.error.message);
    }

    if (editing.profile_id) {
      const profileResult = await supabase
        .from("profiles")
        .update({
          full_name: draft.full_name.trim(),
          phone: draft.mobile.trim() || null,
          job_title: draft.job_title.trim() || null,
        })
        .eq("id", editing.profile_id);
      if (profileResult.error) {
        setSaving(false);
        void qc.invalidateQueries({ queryKey: ["staff"] });
        return void toast.error(`Staff saved, but linked profile update failed: ${profileResult.error.message}`);
      }

      const add = draftRoles.filter((role) => !editing.roles.includes(role));
      const del = editing.roles.filter((role) => !draftRoles.includes(role));
      const roleResults = await Promise.all([
        add.length
          ? supabase
              .from("user_roles")
              .insert(add.map((role) => ({ user_id: editing.profile_id!, role })))
          : Promise.resolve({ error: null }),
        del.length
          ? supabase
              .from("user_roles")
              .delete()
              .eq("user_id", editing.profile_id)
              .in("role", del)
          : Promise.resolve({ error: null }),
      ]);
      const roleError = roleResults.find((result) => result.error)?.error;
      if (roleError) {
        setSaving(false);
        void qc.invalidateQueries({ queryKey: ["staff"] });
        return void toast.error(`Staff saved, but login-role update failed: ${roleError.message}`);
      }
    }

    setSaving(false);
    toast.success("Staff member updated");
    setEditing(null);
    void qc.invalidateQueries({ queryKey: ["staff"] });
    invalidateStaffOptions();
    if (editing.profile_id === user?.id) void refresh();
  };

  const addStaff = async (payload: Payload) => {
    const fullName = String(payload.full_name ?? "").trim();
    const role = STAFF_ROLES.find((candidate) => candidate === payload.role);
    if (!fullName) return void toast.error("Name is required");
    if (!role) return void toast.error("Select a valid staff role");

    const { error } = await staffDb.from("staff_members").insert({
      full_name: fullName,
      mobile: String(payload.mobile ?? "").trim() || null,
      job_title: String(payload.job_title ?? "").trim() || null,
      role,
      is_active: true,
    });
    if (error) return void toast.error(error.message);

    toast.success("Staff member added");
    setAdding(false);
    void qc.invalidateQueries({ queryKey: ["staff"] });
    invalidateStaffOptions();
  };

  const toggleActive = async (s: StaffRow, active: boolean) => {
    const { error } = await staffDb
      .from("staff_members")
      .update({ is_active: active })
      .eq("id", s.id);
    if (error) return void toast.error(error.message);
    toast.success(active ? "Staff member activated" : "Staff member deactivated");
    void qc.invalidateQueries({ queryKey: ["staff"] });
    invalidateStaffOptions();
  };

  const toggleLoginAccess = async (s: StaffRow, active: boolean) => {
    if (!s.profile_id) return;
    if (s.profile_id === user?.id && !active) {
      return void toast.error("You can't deactivate your own login");
    }
    if (s.email?.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL && !active) {
      return void toast.error("The primary administrator login cannot be deactivated");
    }
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: active })
      .eq("id", s.profile_id);
    if (error) return void toast.error(error.message);
    toast.success(active ? "Login access restored" : "Login access removed");
    void qc.invalidateQueries({ queryKey: ["staff"] });
    if (s.profile_id === user?.id) void refresh();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff"
        description="Manage staff details and assignment availability. Login access is managed separately."
        actions={
          isAdmin ? (
            <Button onClick={() => setAdding(true)}>
              <UserPlus className="mr-1.5 size-4" /> Add staff
            </Button>
          ) : undefined
        }
      />

      <div className="flex items-start gap-3 rounded-xl border border-info/20 bg-info-soft p-4 text-sm text-info">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          Staff can be added without an email or login. Staff roles describe their work; only linked login accounts have
          access permissions.
        </p>
      </div>

      <div className="surface overflow-hidden">
        <div className="border-b p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff…" className="pl-9" />
          </div>
        </div>
        {staff.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : staff.isError ? (
          <div className="p-6 text-sm text-destructive" role="alert">
            Could not load staff: {staff.error.message}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead>Name</TableHead>
                  <TableHead>Mobile</TableHead>
                  <TableHead>Job title</TableHead>
                  <TableHead>Staff role</TableHead>
                  <TableHead>Login permissions</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Staff active</TableHead>
                  <TableHead>Login access</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                      {q ? "No staff match your search." : "No staff members yet."}
                    </TableCell>
                  </TableRow>
                ) : rows.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-accent-foreground">
                          {initials(s.full_name)}
                        </span>
                        <span>
                          <span className="block font-semibold">
                            {s.full_name || "Unnamed"}
                            {s.profile_id === user?.id && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
                          </span>
                          <span className="text-xs text-muted-foreground">{s.email ?? "No login account"}</span>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{s.mobile ?? "—"}</TableCell>
                    <TableCell>{s.job_title ?? "—"}</TableCell>
                    <TableCell>
                      {s.role ? ROLE_LABELS[s.role as AppRole] ?? s.role : "—"}
                    </TableCell>
                    <TableCell>
                      {s.roles.length ? (
                        <div className="flex flex-wrap gap-1">
                          {s.roles.map((role) => (
                            <StatusBadge
                              key={role}
                              value={role}
                              tone={role === "admin" ? "primary" : "info"}
                              label={ROLE_LABELS[role]}
                            />
                          ))}
                        </div>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{fmtDate(s.created_at)}</TableCell>
                    <TableCell>
                      <Switch
                        checked={s.is_active}
                        disabled={!isAdmin}
                        aria-label={`${s.is_active ? "Deactivate" : "Activate"} ${s.full_name}`}
                        onCheckedChange={(checked) => void toggleActive(s, checked)}
                      />
                    </TableCell>
                    <TableCell>
                      {s.profile_id ? (
                        <Switch
                          checked={Boolean(s.accountActive)}
                          disabled={!isAdmin || s.profile_id === user?.id || s.email?.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL}
                          aria-label={`${s.accountActive ? "Remove" : "Restore"} login access for ${s.full_name}`}
                          onCheckedChange={(checked) => void toggleLoginAccess(s, checked)}
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">No login</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {isAdmin && (
                        <div className="flex items-center justify-end">
                          <Button variant="ghost" size="icon" aria-label="View staff member" onClick={() => setViewing(s)}>
                            <Eye />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Edit staff member" onClick={() => open(s)}>
                            <Pencil />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <SectionCard title="Role permissions" description="What each role can create and edit. Only admins and managers can delete.">
        <div className="-mx-5 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="pl-5">Module</TableHead>
                {ALL_ROLES.map((r) => (
                  <TableHead key={r} className="text-center">
                    {ROLE_LABELS[r]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(WRITE_ROLES).map(([mod, roles]) => (
                <TableRow key={mod}>
                  <TableCell className="pl-5 font-medium capitalize">{mod.replace(/_/g, " ")}</TableCell>
                  {ALL_ROLES.map((r) => (
                    <TableCell key={r} className="text-center">
                      {(roles as AppRole[]).includes(r) ? <ShieldCheck className="mx-auto size-4 text-success" /> : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add staff member</DialogTitle>
            <DialogDescription>Add a staff member without creating a login account.</DialogDescription>
          </DialogHeader>
          <RecordForm
            fields={ADD_STAFF_FIELDS}
            submitLabel="Add staff"
            onSubmit={addStaff}
            onCancel={() => setAdding(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewing?.full_name || "Staff details"}</DialogTitle>
            <DialogDescription>{viewing?.email ?? "Login-free staff member"}</DialogDescription>
          </DialogHeader>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Mobile</dt><dd>{viewing?.mobile || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Job title</dt><dd>{viewing?.job_title || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Staff role</dt><dd>{viewing?.role ? ROLE_LABELS[viewing.role as AppRole] ?? viewing.role : "—"}</dd></div>
            <div><dt className="text-muted-foreground">Staff status</dt><dd>{viewing?.is_active ? "Active" : "Inactive"}</dd></div>
            <div><dt className="text-muted-foreground">Login access</dt><dd>{viewing?.profile_id ? (viewing.accountActive ? "Active" : "Inactive") : "No login account"}</dd></div>
            <div><dt className="text-muted-foreground">Added</dt><dd>{viewing ? fmtDate(viewing.created_at) : "—"}</dd></div>
            {viewing?.profile_id && (
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Login permissions</dt>
                <dd className="mt-1 flex flex-wrap gap-1">
                  {viewing.roles.length
                    ? viewing.roles.map((role) => (
                        <StatusBadge key={role} value={role} tone={role === "admin" ? "primary" : "info"} label={ROLE_LABELS[role]} />
                      ))
                    : "No permissions"}
                </dd>
              </div>
            )}
          </dl>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit {editing?.full_name}</DialogTitle>
            <DialogDescription>
              {editing?.email ? `Linked login: ${editing.email}` : "Login-free staff member"}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Full name *</Label>
              <Input value={draft.full_name} onChange={(e) => setDraft({ ...draft, full_name: e.target.value })} />
            </div>
            <div>
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Mobile</Label>
              <Input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={draft.mobile}
                onChange={(e) => {
                  setDraft({ ...draft, mobile: sanitizePhoneNumber(e.target.value) });
                  setMobileError(null);
                }}
                aria-invalid={!!mobileError}
              />
              {mobileError && <p className="mt-1 text-xs font-medium text-destructive" role="alert">{mobileError}</p>}
            </div>
            <div>
              <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Job title</Label>
              <Input value={draft.job_title} onChange={(e) => setDraft({ ...draft, job_title: e.target.value })} />
            </div>
          </div>
          <div>
            <Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Staff role</Label>
            <Select value={draft.role} onValueChange={(role) => setDraft({ ...draft, role })}>
              <SelectTrigger><SelectValue placeholder="Select staff role" /></SelectTrigger>
              <SelectContent>
                {STAFF_ROLES.map((role) => (
                  <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {editing?.profile_id && (
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Login permissions</p>
            <div className="space-y-2">
              {ALL_ROLES.map((r) => (
                <label key={r} className="flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 hover:bg-muted/50">
                  <Checkbox
                    checked={draftRoles.includes(r)}
                    onCheckedChange={(c) => setDraftRoles((prev) => (c ? [...prev, r] : prev.filter((x) => x !== r)))}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-semibold">{ROLE_LABELS[r]}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_HELP[r]}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          )}
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={saving}>
              Save changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
