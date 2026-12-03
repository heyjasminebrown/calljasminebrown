import { fromZonedTime } from "date-fns-tz";
import { APP_TIMEZONE, formatLocal } from "@/lib/format-time";

// Contacts "Follow-up" filter (?followup=...). Days are her (Eastern) days.
export const FOLLOW_UP_FILTERS = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Due by end of this week (incl. overdue)" },
  { value: "next7", label: "Due in the next 7 days" },
  { value: "1", label: "Has a follow-up date" },
  { value: "0", label: "No follow-up date" },
] as const;

export function followUpFilterLabel(value: string): string | null {
  return FOLLOW_UP_FILTERS.find((f) => f.value === value)?.label ?? null;
}

const DAY = 86_400_000;
function startOfDay(offsetDays: number, now: Date): Date {
  const day = formatLocal(new Date(now.getTime() + offsetDays * DAY), "yyyy-MM-dd");
  return fromZonedTime(`${day}T00:00:00`, APP_TIMEZONE);
}

// The next_follow_up_at range for a filter value (from inclusive, to exclusive).
export function followUpRange(value: string | null | undefined, now = new Date()): { from?: string; to?: string } | null {
  switch (value) {
    case "overdue":
      return { to: startOfDay(0, now).toISOString() };
    case "today":
      return { from: startOfDay(0, now).toISOString(), to: startOfDay(1, now).toISOString() };
    case "week": {
      const dow = Number(formatLocal(now, "i")); // 1 = Mon ... 7 = Sun
      return { to: startOfDay(8 - dow, now).toISOString() }; // through Sunday, overdue included
    }
    case "next7":
      return { from: startOfDay(0, now).toISOString(), to: startOfDay(7, now).toISOString() };
    default:
      return null;
  }
}
