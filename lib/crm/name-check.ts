// A "name" that's really a phone number or email address (e.g. a contact
// auto-created from an unknown number). Names like that aren't allowed.
export function looksLikeContactInfo(value: string | null | undefined): boolean {
  const v = (value ?? "").trim();
  if (!v) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return true;
  const digits = v.replace(/\D/g, "");
  return digits.length >= 7 && /^[\d+\s().\-]+$/.test(v);
}

export const NAME_IS_CONTACT_INFO = "That's a phone number or email, not a name. Put it in the Phone or Email field instead.";
