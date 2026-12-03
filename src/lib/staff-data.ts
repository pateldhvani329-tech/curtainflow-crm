import { supabase } from "@/integrations/supabase/client";
import type { Option } from "@/lib/constants";

export type StaffMember = {
  id: string;
  profile_id: string | null;
  full_name: string;
  mobile: string | null;
  job_title: string | null;
  role: string | null;
  is_active: boolean;
  created_at: string;
  profile: {
    id: string;
    email: string | null;
    is_active: boolean;
  } | null;
};

export type StaffOption = Option & {
  profileId: string | null;
  isActive: boolean;
};

// The generated Supabase schema predates the applied staff_members migration.
// Keep the schema boundary here until the remote types can be regenerated.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const staffDb = supabase as any;

export async function fetchStaffMembers(): Promise<StaffMember[]> {
  const { data, error } = await staffDb
    .from("staff_members")
    .select(
      "id, profile_id, full_name, mobile, job_title, role, is_active, created_at, profile:profiles!staff_members_profile_id_fkey(id, email, is_active)",
    )
    .order("full_name");

  if (error) throw error;
  return (data ?? []) as StaffMember[];
}

export async function fetchStaffOptions(): Promise<StaffOption[]> {
  const { data, error } = await staffDb
    .from("staff_members")
    .select("id, profile_id, full_name, is_active")
    .order("full_name");

  if (error) throw error;
  return (data ?? []).map(
    (staff: Pick<StaffMember, "id" | "profile_id" | "full_name" | "is_active">) => ({
      value: staff.id,
      label: staff.full_name || "Unnamed",
      profileId: staff.profile_id,
      isActive: staff.is_active,
    }),
  );
}

export function assignmentStaffOptions(
  options: Array<Option & { isActive?: boolean }>,
  selectedId: string,
): Array<Option & { isActive?: boolean }> {
  return options.filter((option) => option.isActive || option.value === selectedId);
}

export function legacyProfileAssignments(
  fields: Array<{ name: string; legacyProfileField?: string }>,
  values: Record<string, unknown>,
  options: Array<Option & { profileId?: string | null }>,
): Record<string, string | null> {
  const assignments: Record<string, string | null> = {};
  for (const field of fields) {
    if (!field.legacyProfileField) continue;
    const selectedId = String(values[field.name] ?? "");
    assignments[field.legacyProfileField] =
      options.find((option) => option.value === selectedId)?.profileId ?? null;
  }
  return assignments;
}
