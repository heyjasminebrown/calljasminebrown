"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { findOrCreateContact } from "@/lib/crm/find-or-create-contact";
import { upsertActivity } from "@/lib/crm/activities";
import { updateEngagementTag } from "@/lib/crm/engagement";
import { looksLikeContactInfo, NAME_IS_CONTACT_INFO } from "@/lib/crm/name-check";

type Result = { ok: true; contactId?: string } | { ok: false; error: string };

// Name an unknown number: it becomes a contact and its held texts/calls
// move onto that contact's timeline.
export async function addHeldNumberAsContact(phone: string, firstNameInput: string, lastNameInput: string): Promise<Result> {
  const firstName = firstNameInput.trim();
  const lastName = lastNameInput.trim();
  if (!firstName) return { ok: false, error: "Add their first name." };
  if (looksLikeContactInfo(firstName) || looksLikeContactInfo(lastName)) return { ok: false, error: NAME_IS_CONTACT_INFO };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session expired - sign in again." };

  const { data: held, error: loadError } = await supabase.from("held_quo_events").select("*").eq("phone", phone).order("occurred_at");
  if (loadError) return { ok: false, error: loadError.message };

  const contact = await findOrCreateContact(supabase, user.id, { phone, firstName, lastName: lastName || null, leadSource: "Quo" });
  if (!contact) return { ok: false, error: "Couldn't create the contact." };

  for (const e of held ?? []) {
    const isText = e.kind === "text";
    await upsertActivity(supabase, user.id, contact.id, "quo", isText ? "quo_message_id" : "quo_call_id", e.quo_id as string, {
      type: isText ? "text" : "call",
      direction: e.direction,
      occurred_at: e.occurred_at,
      body: e.body,
      metadata: { ...(e.metadata ?? {}), [isText ? "quo_message_id" : "quo_call_id"]: e.quo_id },
    });
  }
  const { error: deleteError } = await supabase.from("held_quo_events").delete().eq("phone", phone);
  if (deleteError) return { ok: false, error: `Contact added, but the held messages couldn't be cleared: ${deleteError.message}` };
  await updateEngagementTag(supabase, user.id, contact.id);

  revalidatePath("/messages");
  revalidatePath("/messages/unknown");
  return { ok: true, contactId: contact.id };
}

// Not someone to keep: forget this number's held texts/calls (they stay in
// Quo). If they text again, they show up here again.
export async function dismissHeldNumber(phone: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.from("held_quo_events").delete().eq("phone", phone);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/messages");
  revalidatePath("/messages/unknown");
  return { ok: true };
}
