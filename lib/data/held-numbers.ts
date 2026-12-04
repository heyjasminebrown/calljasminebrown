import { createClient } from "@/lib/supabase/server";
import { groupHeldEvents, type HeldNumber } from "@/lib/crm/held-numbers";

export async function listHeldNumbers(): Promise<{ numbers: HeldNumber[]; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("held_quo_events")
    .select("id, phone, kind, direction, body, occurred_at, metadata")
    .order("occurred_at", { ascending: true })
    .limit(2000);
  if (error) {
    // Before migration 0093 runs the table doesn't exist yet.
    if (/does not exist|schema cache/i.test(error.message)) return { numbers: [], error: null };
    return { numbers: [], error: error.message };
  }
  return { numbers: groupHeldEvents((data ?? []) as Parameters<typeof groupHeldEvents>[0]), error: null };
}
