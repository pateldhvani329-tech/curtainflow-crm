import { describe, expect, it } from "vitest";
import {
  assignmentStaffOptions,
  legacyProfileAssignments,
  type StaffOption,
} from "./staff-data";

const staffOptions: StaffOption[] = [
  { value: "active-login", label: "Active Login", profileId: "profile-1", isActive: true },
  { value: "active-no-login", label: "Active No Login", profileId: null, isActive: true },
  { value: "inactive-login", label: "Inactive Login", profileId: "profile-2", isActive: false },
];

describe("staff assignment data", () => {
  it("offers active staff and retains only the currently selected inactive staff", () => {
    expect(assignmentStaffOptions(staffOptions, "inactive-login").map((option) => option.value)).toEqual([
      "active-login",
      "active-no-login",
      "inactive-login",
    ]);
    expect(assignmentStaffOptions(staffOptions, "").map((option) => option.value)).toEqual([
      "active-login",
      "active-no-login",
    ]);
  });

  it("keeps the legacy profile ID for linked staff and null for login-free staff", () => {
    const fields = [
      { name: "assigned_staff_id", legacyProfileField: "assigned_to" },
      { name: "installer_staff_id", legacyProfileField: "installer_id" },
    ];

    expect(
      legacyProfileAssignments(
        fields,
        { assigned_staff_id: "active-login", installer_staff_id: "active-no-login" },
        staffOptions,
      ),
    ).toEqual({ assigned_to: "profile-1", installer_id: null });
  });
});
