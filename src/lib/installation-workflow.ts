import { isBefore, parseISO, startOfDay } from "date-fns";

export interface InstallationItem {
  id: string;
  room?: string;
  description: string;
  dimensions?: string;
  installed?: boolean;
}

export function isInstallationOverdue(dateStr: string, status: string): boolean {
  if (status === "completed" || status === "cancelled") return false;
  try {
    const scheduled = parseISO(dateStr);
    return isBefore(scheduled, startOfDay(new Date()));
  } catch {
    return false;
  }
}

export function canCompleteInstallation(status: string): boolean {
  return status === "scheduled" || status === "in_progress" || status === "rescheduled";
}
