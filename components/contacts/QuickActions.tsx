"use client";

import { NO_NAME } from "@/lib/utils";
import { useState } from "react";
import { Phone, MessageSquare, Mail, CalendarPlus, CalendarClock, Instagram } from "lucide-react";
import { cn } from "@/lib/utils";
import { openQuoCall, openQuoText } from "@/lib/quo/call-link";
import { ScheduleMeetingModal } from "@/components/contacts/ScheduleMeetingModal";
import { SchedulingLinkModal } from "@/components/contacts/SchedulingLinkModal";
import { InstagramMessageModal } from "@/components/contacts/InstagramMessageModal";
import { EmailComposeModal } from "@/components/contacts/EmailComposeModal";

const actionClass =
  "flex flex-1 flex-col items-center gap-1.5 rounded-xl border border-neutral-200 py-3 text-sm font-medium text-neutral-600";

function ActionButton({
  onClick,
  icon: Icon,
  label,
  disabled,
}: {
  onClick: () => void;
  icon: typeof Phone;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(actionClass, disabled ? "opacity-40" : "active:bg-neutral-50")}
    >
      <Icon size={19} />
      {label}
    </button>
  );
}

export function QuickActions({
  contactId,
  contactName,
  phone,
  email,
  instagramSenderId,
}: {
  contactId: string;
  contactName: string;
  phone?: string | null;
  email?: string | null;
  instagramSenderId?: string | null;
}) {
  const [composing, setComposing] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [sendingSchedulingLink, setSendingSchedulingLink] = useState(false);
  const [messagingInstagram, setMessagingInstagram] = useState(false);
  const firstName = contactName === NO_NAME ? "" : (contactName.split(" ")[0] ?? "");

  return (
    <div className="flex gap-2">
      <ActionButton onClick={() => phone && openQuoCall(phone)} icon={Phone} label="Call" disabled={!phone} />
      <ActionButton onClick={() => phone && openQuoText(phone)} icon={MessageSquare} label="Text" disabled={!phone} />
      <ActionButton onClick={() => setComposing(true)} icon={Mail} label="Email" disabled={!email} />
      <ActionButton onClick={() => setScheduling(true)} icon={CalendarPlus} label="Schedule" disabled={!email} />
      <ActionButton onClick={() => setSendingSchedulingLink(true)} icon={CalendarClock} label="Book" disabled={!phone} />
      {instagramSenderId && <ActionButton onClick={() => setMessagingInstagram(true)} icon={Instagram} label="Instagram" />}
      {composing && email && (
        <EmailComposeModal contactId={contactId} email={email} contactName={firstName || contactName} onClose={() => setComposing(false)} />
      )}
      {scheduling && (
        <ScheduleMeetingModal contactId={contactId} contactName={contactName} email={email ?? null} onClose={() => setScheduling(false)} />
      )}
      {sendingSchedulingLink && (
        <SchedulingLinkModal contactId={contactId} firstName={firstName} phone={phone ?? null} onClose={() => setSendingSchedulingLink(false)} />
      )}
      {messagingInstagram && instagramSenderId && (
        <InstagramMessageModal igSenderId={instagramSenderId} contactName={firstName} onClose={() => setMessagingInstagram(false)} />
      )}
    </div>
  );
}
