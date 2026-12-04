"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Phone } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { addHeldNumberAsContact, dismissHeldNumber } from "@/app/(app)/messages/unknown/actions";
import { formatLocal } from "@/lib/format-time";
import { formatPhone } from "@/lib/utils";
import type { HeldNumber } from "@/lib/crm/held-numbers";

export function HeldNumberCard({ number }: { number: HeldNumber }) {
  const router = useRouter();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [busy, setBusy] = useState<"add" | "dismiss" | null>(null);
  const [error, setError] = useState("");
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const events = showAll ? number.events : number.events.slice(-4);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy("add");
    setError("");
    const result = await addHeldNumberAsContact(number.phone, first, last);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push(result.contactId ? `/contacts/${result.contactId}` : "/messages/unknown");
    router.refresh();
  }

  async function dismiss() {
    setBusy("dismiss");
    setError("");
    const result = await dismissHeldNumber(number.phone);
    setBusy(null);
    if (!result.ok) setError(result.error);
    else router.refresh();
  }

  return (
    <div className="rounded-2xl border border-[#ddd7da] bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[16px] font-semibold text-neutral-900">{formatPhone(number.phone) || number.phone}</p>
        <p className="text-[13px] text-neutral-500">
          {[number.texts && `${number.texts} text${number.texts === 1 ? "" : "s"}`, number.calls && `${number.calls} call${number.calls === 1 ? "" : "s"}`]
            .filter(Boolean)
            .join(" · ")}{" "}
          · last {formatLocal(number.lastAt, "EEE MM/dd h:mm a")}
        </p>
      </div>

      <ul className="mt-3 space-y-1.5">
        {number.events.length > 4 && !showAll && (
          <li>
            <button type="button" onClick={() => setShowAll(true)} className="text-[13px] font-medium text-[#34223a]">
              Show all {number.events.length}
            </button>
          </li>
        )}
        {events.map((e) => (
          <li key={e.id} className="flex gap-2 text-[14px]">
            <span className="mt-0.5 shrink-0 text-neutral-400">{e.kind === "text" ? <MessageSquare size={14} /> : <Phone size={14} />}</span>
            <span className="min-w-0 flex-1 text-neutral-800">
              <span className="text-neutral-400">{e.direction === "outbound" ? "You: " : "Them: "}</span>
              {e.kind === "text"
                ? e.body || "(no text)"
                : `${e.direction === "outbound" ? "Outgoing" : "Incoming"} call${e.durationSeconds != null ? ` · ${Math.floor(e.durationSeconds / 60)}m ${e.durationSeconds % 60}s` : ""}`}
            </span>
            <span className="shrink-0 text-[12px] text-neutral-400">{formatLocal(e.occurredAt, "MM/dd h:mm a")}</span>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="mt-4 flex flex-wrap items-center gap-2">
        <Input placeholder="First name" value={first} onChange={(e) => setFirst(e.target.value)} className="!w-40 flex-1" aria-label="First name" />
        <Input placeholder="Last name" value={last} onChange={(e) => setLast(e.target.value)} className="!w-40 flex-1" aria-label="Last name" />
        <Button type="submit" disabled={busy !== null || !first.trim()} className="shrink-0">
          {busy === "add" ? "Adding…" : "Add as contact"}
        </Button>
        {confirmDismiss ? (
          <span className="flex items-center gap-2 text-[13px]">
            <button type="button" disabled={busy !== null} onClick={() => void dismiss()} className="font-semibold text-red-700 underline">
              {busy === "dismiss" ? "Dismissing…" : "Dismiss"}
            </button>
            <button type="button" onClick={() => setConfirmDismiss(false)} className="font-medium text-neutral-500">
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmDismiss(true)} className="shrink-0 text-[13px] font-medium text-neutral-500 hover:text-red-700">
            Dismiss
          </button>
        )}
      </form>
      {confirmDismiss && <p className="mt-1 text-[12px] text-neutral-500">Dismissing forgets these here (they stay in Quo). If they text again, they&apos;ll show up again.</p>}
      {error && <p className="mt-2 text-[13px] font-medium text-red-600">{error}</p>}
    </div>
  );
}
