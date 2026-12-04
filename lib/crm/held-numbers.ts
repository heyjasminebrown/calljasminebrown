import type { SupabaseClient } from "@supabase/supabase-js";
import { findOrCreateContact, loadMatchCandidates } from "@/lib/crm/find-or-create-contact";
import { looksLikeContactInfo } from "@/lib/crm/name-check";
import { quoFetch } from "@/lib/quo/client";
import { normalizePhone, phonesMatch, toE164 } from "@/lib/phone";

// Nobody is added to the CRM without a name. A text or call from a number
// that isn't a contact yet becomes a contact only when the name is known
// (saved in Quo); otherwise it's held in held_quo_events until Jasmine
// names the person (Messages -> Unknown numbers) or dismisses them.

type AnyRecord = Record<string, unknown>;

export async function findContactIdByPhone(admin: SupabaseClient, ownerId: string, phone: string | null): Promise<string | null> {
  if (!normalizePhone(phone)) return null;
  const candidates = await loadMatchCandidates(admin, ownerId);
  const match = candidates.find((c) => phonesMatch(c.phone, phone) || phonesMatch(c.secondary_phone, phone));
  return match?.id ?? null;
}

// The name saved for this number in Quo, if any. Quo's webhook lists the
// matching Quo contact ids in data.context.contacts.ids.
export async function quoNameForNumber(body: AnyRecord, phone: string | null): Promise<{ firstName: string; lastName: string | null } | null> {
  const ctx = (body.data as AnyRecord | undefined)?.context as AnyRecord | undefined;
  const ids = ((ctx?.contacts as AnyRecord | undefined)?.ids as unknown[] | undefined)?.filter((x): x is string => typeof x === "string") ?? [];
  for (const id of ids.slice(0, 5)) {
    try {
      const res = await quoFetch(`/contacts/${encodeURIComponent(id)}`, { method: "GET" });
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: { defaultFields?: AnyRecord } };
      const fields = json.data?.defaultFields ?? {};
      const numbers = ((fields.phoneNumbers as AnyRecord[] | undefined) ?? []).map((p) => String(p.value ?? ""));
      if (phone && numbers.length > 0 && !numbers.some((n) => phonesMatch(n, phone))) continue; // someone else (e.g. her own line)
      const firstName = String(fields.firstName ?? "").trim();
      const lastName = String(fields.lastName ?? "").trim();
      if (firstName && !looksLikeContactInfo(firstName)) return { firstName, lastName: lastName && !looksLikeContactInfo(lastName) ? lastName : null };
    } catch {
      // Quo lookup is best-effort; without a name the event is held.
    }
  }
  return null;
}

// The contact for this number: an existing one, or a new one when Quo
// knows their name. null = unknown and unnamed (hold it).
export async function resolveQuoContact(
  admin: SupabaseClient,
  ownerId: string,
  phone: string | null,
  body: AnyRecord,
  leadSource: string,
): Promise<{ id: string; wasCreated: boolean } | null> {
  const existingId = await findContactIdByPhone(admin, ownerId, phone);
  if (existingId) return { id: existingId, wasCreated: false };
  const name = await quoNameForNumber(body, phone);
  if (!name) return null;
  const created = await findOrCreateContact(admin, ownerId, { phone, firstName: name.firstName, lastName: name.lastName, leadSource });
  return created ? { id: created.id, wasCreated: created.wasCreated } : null;
}

export type HeldEvent = {
  phone: string;
  kind: "text" | "call";
  direction: string;
  body: string | null;
  occurredAt: string;
  quoId: string;
  metadata: AnyRecord;
};

export async function holdQuoEvent(admin: SupabaseClient, ownerId: string, e: HeldEvent) {
  const { error } = await admin.from("held_quo_events").upsert(
    {
      owner_id: ownerId,
      phone: toE164(e.phone) ?? e.phone,
      kind: e.kind,
      direction: e.direction,
      body: e.body,
      occurred_at: e.occurredAt,
      quo_id: e.quoId,
      metadata: e.metadata,
    },
    { onConflict: "owner_id,kind,quo_id" },
  );
  if (error) throw new Error(`Couldn't hold the ${e.kind} from ${e.phone}: ${error.message}`);
}

// A held call's recording / transcript / summary arriving later.
export async function patchHeldCall(admin: SupabaseClient, ownerId: string, quoId: string, patch: AnyRecord): Promise<boolean> {
  const { data } = await admin.from("held_quo_events").select("id, metadata").eq("owner_id", ownerId).eq("kind", "call").eq("quo_id", quoId).maybeSingle();
  if (!data) return false;
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v != null));
  const { error } = await admin
    .from("held_quo_events")
    .update({ metadata: { ...((data.metadata as AnyRecord) ?? {}), ...clean } })
    .eq("id", data.id);
  return !error;
}

export type HeldNumber = {
  phone: string;
  texts: number;
  calls: number;
  lastAt: string;
  preview: string;
  events: { id: string; kind: "text" | "call"; direction: string; body: string | null; occurredAt: string; durationSeconds: number | null }[];
};

export function groupHeldEvents(
  rows: { id: string; phone: string; kind: "text" | "call"; direction: string; body: string | null; occurred_at: string; metadata: AnyRecord | null }[],
): HeldNumber[] {
  const byPhone = new Map<string, HeldNumber>();
  for (const r of rows) {
    const n = byPhone.get(r.phone) ?? { phone: r.phone, texts: 0, calls: 0, lastAt: r.occurred_at, preview: "", events: [] };
    if (r.kind === "text") n.texts++;
    else n.calls++;
    n.events.push({
      id: r.id,
      kind: r.kind,
      direction: r.direction,
      body: r.body,
      occurredAt: r.occurred_at,
      durationSeconds: typeof r.metadata?.duration_seconds === "number" ? (r.metadata.duration_seconds as number) : null,
    });
    if (r.occurred_at >= n.lastAt) {
      n.lastAt = r.occurred_at;
      n.preview = r.kind === "text" ? (r.body ?? "").replace(/\s+/g, " ").trim() || "Text" : `${r.direction === "outbound" ? "Outgoing" : "Incoming"} call`;
    }
    byPhone.set(r.phone, n);
  }
  for (const n of byPhone.values()) n.events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  return [...byPhone.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
