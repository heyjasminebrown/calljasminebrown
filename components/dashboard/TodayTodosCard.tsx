"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, ListTodo, Plus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { setTasksDueDate } from "@/app/(app)/today-actions";
import { isTaskDueNow, taskDueLabel } from "@/lib/crm/today-v1";
import { TODAY_CARD } from "@/components/dashboard/today-home-layout";
import { Button, Input } from "@/components/ui";
import { dateInputToAppIso, formatLocal } from "@/lib/format-time";
import { cn } from "@/lib/utils";
import type { WorklistTask } from "@/lib/data/today";

const DAY = 86_400_000;
const UNDO_MS = 10_000;
// A calendar day (YYYY-MM-DD) in her time zone, `offset` days from today.
const dayFromToday = (offset: number) => formatLocal(new Date(Date.now() + offset * DAY), "yyyy-MM-dd");
// Next Monday (or the Monday after, if today is Monday).
function nextMonday() {
  const dow = Number(formatLocal(new Date(), "i")); // 1 = Mon ... 7 = Sun
  return dayFromToday(dow === 1 ? 7 : 8 - dow);
}

const chip =
  "rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";

// Quick picks plus any date. Used for one task or for "Move all".
function DuePicker({
  current,
  busy,
  onPick,
  onClose,
  allowClear,
}: {
  current: string | null;
  busy: boolean;
  onPick: (date: string | null) => void;
  onClose: () => void;
  allowClear: boolean;
}) {
  const [custom, setCustom] = useState(current ? formatLocal(current, "yyyy-MM-dd") : dayFromToday(1));
  const quick: { label: string; date: string }[] = [
    { label: "Today", date: dayFromToday(0) },
    { label: "Tomorrow", date: dayFromToday(1) },
    { label: "Next Monday", date: nextMonday() },
    { label: "In a week", date: dayFromToday(7) },
  ];
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-[#f6f3f5] p-2.5">
      {quick.map((q) => (
        <button key={q.label} type="button" disabled={busy} onClick={() => onPick(q.date)} className={chip}>
          {q.label}
        </button>
      ))}
      <span className="flex items-center gap-1.5">
        <input
          type="date"
          value={custom}
          min={dayFromToday(0)}
          onChange={(e) => setCustom(e.target.value)}
          className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[13px]"
          aria-label="Due date"
        />
        <button
          type="button"
          disabled={busy || !custom}
          onClick={() => onPick(custom)}
          className={cn(chip, "border-transparent bg-[#34223a] text-white hover:bg-[#34223a]")}
        >
          {busy ? "Saving…" : "Set"}
        </button>
      </span>
      {allowClear && (
        <button type="button" disabled={busy} onClick={() => onPick(null)} className="text-[13px] font-medium text-neutral-500">
          No date
        </button>
      )}
      <button type="button" onClick={onClose} className="ml-auto text-[13px] font-medium text-neutral-500">
        Cancel
      </button>
    </div>
  );
}

type ContactOption = { id: string; name: string };

// Optional contact for a new task: type to search contacts by name.
function ContactSearch({ value, onChange }: { value: ContactOption | null; onChange: (c: ContactOption | null) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ContactOption[]>([]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const handle = setTimeout(async () => {
      const supabase = createClient();
      const term = q.replace(/[%_,()]/g, " ").trim();
      const [first, ...rest] = term.split(/\s+/);
      let req = supabase.from("contacts").select("id, first_name, last_name").eq("archived", false).limit(8);
      req = rest.length
        ? req.ilike("first_name", `${first}%`).ilike("last_name", `${rest.join(" ")}%`)
        : req.or(`first_name.ilike.${first}%,last_name.ilike.${first}%`);
      const { data } = await req.order("first_name");
      if (!cancelled) setResults((data ?? []).map((c) => ({ id: c.id as string, name: `${c.first_name} ${c.last_name ?? ""}`.trim() })));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query]);

  if (value) {
    return (
      <span className="flex items-center gap-1.5 rounded-full bg-[#f5e6dc] px-3 py-1.5 text-[13px] font-medium text-[#34223a]">
        {value.name}
        <button type="button" onClick={() => onChange(null)} aria-label="Remove contact">
          <X size={13} />
        </button>
      </span>
    );
  }
  return (
    <div className="relative min-w-[180px] flex-1">
      <Input placeholder="Contact (optional)" value={query} onChange={(e) => setQuery(e.target.value)} className="!py-1.5 text-[14px]" />
      {results.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(r);
                  setQuery("");
                  setResults([]);
                }}
                className="w-full px-3 py-2 text-left text-[14px] hover:bg-neutral-50"
              >
                {r.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AddTaskForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(dayFromToday(0));
  const [contact, setContact] = useState<ContactOption | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError("");
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      setError("Your session expired - sign in again.");
      return;
    }
    const { error: insertError } = await supabase.from("tasks").insert({
      owner_id: user.id,
      title: title.trim(),
      due_at: due ? dateInputToAppIso(due) : null,
      contact_id: contact?.id ?? null,
    });
    setSaving(false);
    if (insertError) {
      setError(`Couldn't add it: ${insertError.message}`);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={save} className="mx-4 mt-2 space-y-2 rounded-xl bg-[#f6f3f5] p-3 sm:mx-5">
      <Input autoFocus placeholder="What needs doing?" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Task" />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          className="rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-[13px]"
          aria-label="Due date (optional)"
        />
        <ContactSearch value={contact} onChange={setContact} />
      </div>
      {error && <p className="text-[13px] text-red-600">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || !title.trim()}>
          {saving ? "Adding…" : "Add task"}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function TodayTodosCard({ tasks, doneTasks = [] }: { tasks: WorklistTask[]; doneTasks?: WorklistTask[] }) {
  const router = useRouter();
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [undo, setUndo] = useState<WorklistTask | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  const open = tasks.filter((task) => !doneIds.has(task.id));
  const dueNow = open.filter((t) => isTaskDueNow(t.dueAt));
  const upcoming = open.filter((t) => !isTaskDueNow(t.dueAt));
  const shown = showUpcoming ? [...dueNow, ...upcoming] : dueNow;

  async function complete(task: WorklistTask) {
    setError("");
    const supabase = createClient();
    const { error: updateError } = await supabase.from("tasks").update({ completed_at: new Date().toISOString() }).eq("id", task.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDoneIds((prev) => new Set(prev).add(task.id));
    // "Done · Undo" for a few seconds, in case it was a slip.
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo(task);
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
    router.refresh();
  }

  async function reopen(task: WorklistTask) {
    setError("");
    const supabase = createClient();
    const { error: updateError } = await supabase.from("tasks").update({ completed_at: null }).eq("id", task.id);
    if (updateError) {
      setError(`Couldn't bring it back: ${updateError.message}`);
      return;
    }
    setDoneIds((prev) => {
      const next = new Set(prev);
      next.delete(task.id);
      return next;
    });
    if (undo?.id === task.id) setUndo(null);
    router.refresh();
  }

  async function saveTitle() {
    if (!renaming) return;
    const title = renaming.title.trim();
    if (!title) return;
    setError("");
    const supabase = createClient();
    const { error: updateError } = await supabase.from("tasks").update({ title }).eq("id", renaming.id);
    if (updateError) {
      setError(`Couldn't rename it: ${updateError.message}`);
      return;
    }
    setRenaming(null);
    router.refresh();
  }

  async function move(ids: string[], date: string | null) {
    setBusy(true);
    setError("");
    const result = await setTasksDueDate(ids, date);
    setBusy(false);
    if (!result.ok) {
      setError(`Couldn't change the date: ${result.error}`);
      return;
    }
    setEditing(null);
    router.refresh();
  }

  const recentlyDone = doneTasks.filter((t) => !open.some((o) => o.id === t.id));

  return (
    <section data-today-home="todos" className={cn("h-full overflow-visible", TODAY_CARD)}>
      <div className="flex items-center gap-2 px-4 pt-4 sm:px-5">
        <ListTodo size={16} strokeWidth={1.7} className="text-[#34223a]" />
        <h2 className="text-[15px] font-semibold text-neutral-900">Tasks</h2>
        <div className="ml-auto flex items-center gap-4">
          {dueNow.length > 1 && editing !== "all" && (
            <button type="button" onClick={() => setEditing("all")} className="text-[13px] font-medium text-[#34223a]">
              Move all to…
            </button>
          )}
          {!adding && (
            <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1 text-[13px] font-semibold text-[#34223a]">
              <Plus size={14} /> Add
            </button>
          )}
        </div>
      </div>

      {adding && (
        <AddTaskForm
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      )}

      {editing === "all" && (
        <div className="px-4 sm:px-5">
          <p className="mt-2 text-[13px] text-neutral-500">Move all {dueNow.length} tasks due now to:</p>
          <DuePicker current={null} busy={busy} allowClear={false} onClose={() => setEditing(null)} onPick={(d) => void move(dueNow.map((t) => t.id), d)} />
        </div>
      )}
      {error && <p className="px-5 pt-2 text-[13px] text-red-600">{error}</p>}

      {undo && (
        <div className="mx-4 mt-2 flex items-center gap-3 rounded-xl bg-[#34223a] px-3.5 py-2.5 text-[14px] text-white sm:mx-5">
          <Check size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">Done: {undo.title}</span>
          <button type="button" onClick={() => void reopen(undo)} className="shrink-0 font-semibold text-peach underline">
            Undo
          </button>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="px-4 py-5 text-[14px] text-neutral-400 sm:px-5">{upcoming.length ? "Nothing due today." : "Nothing on the list right now."}</p>
      ) : (
        <ul className="mt-1">
          {shown.map((task, i) => {
            const due = taskDueLabel(task.dueAt);
            const overdue = due?.startsWith("Overdue");
            const isRenaming = renaming?.id === task.id;
            return (
              <li key={task.id} className={cn("px-4 py-3.5 sm:px-5", i > 0 && "border-t border-[#ddd7da]/80")}>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void complete(task)}
                    aria-label={`Complete ${task.title}`}
                    className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border border-neutral-300 bg-white"
                  >
                    <Check size={12} className="opacity-0" />
                  </button>
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void saveTitle();
                        }}
                        className="flex gap-2"
                      >
                        <Input
                          autoFocus
                          value={renaming.title}
                          onChange={(e) => setRenaming({ id: task.id, title: e.target.value })}
                          onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                          className="!py-1 text-[15px]"
                          aria-label="Task title"
                        />
                        <Button type="submit" size="sm" disabled={!renaming.title.trim()}>
                          Save
                        </Button>
                        <Button type="button" size="sm" variant="secondary" onClick={() => setRenaming(null)}>
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRenaming({ id: task.id, title: task.title })}
                        title="Edit"
                        className="block w-full truncate text-left text-[15px] text-neutral-800 hover:underline"
                      >
                        {task.title}
                      </button>
                    )}
                    {task.contactId && task.contactName && !isRenaming && (
                      <Link href={`/contacts/${task.contactId}`} className="block truncate text-[12px] font-medium text-[#34223a] hover:underline">
                        {task.contactName}
                      </Link>
                    )}
                  </div>
                  {!isRenaming && (
                    <button
                      type="button"
                      onClick={() => setEditing(editing === task.id ? null : task.id)}
                      title="Change due date"
                      className={cn(
                        "flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[13px] font-medium hover:bg-neutral-100",
                        overdue ? "text-red-600" : "text-[#34223a]",
                      )}
                    >
                      <CalendarDays size={13} />
                      {due ?? "Add date"}
                    </button>
                  )}
                </div>
                {editing === task.id && (
                  <DuePicker current={task.dueAt} busy={busy} allowClear onClose={() => setEditing(null)} onPick={(d) => void move([task.id], d)} />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {upcoming.length > 0 && (
        <button
          type="button"
          onClick={() => setShowUpcoming((v) => !v)}
          className="w-full border-t border-[#ddd7da]/80 px-4 py-2.5 text-left text-[13px] font-medium text-neutral-500 hover:bg-neutral-50 sm:px-5"
        >
          {showUpcoming ? "Hide upcoming" : `Show ${upcoming.length} upcoming`}
        </button>
      )}

      {recentlyDone.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="w-full border-t border-[#ddd7da]/80 px-4 py-2.5 text-left text-[13px] font-medium text-neutral-500 hover:bg-neutral-50 sm:px-5"
          >
            {showDone ? "Hide done" : `Show done (last 7 days) · ${recentlyDone.length}`}
          </button>
          {showDone && (
            <ul className="pb-2">
              {recentlyDone.map((task) => (
                <li key={task.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <button
                    type="button"
                    onClick={() => void reopen(task)}
                    aria-label={`Bring back ${task.title}`}
                    title="Uncheck to bring it back"
                    className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border border-[#34223a] bg-[#34223a] text-white"
                  >
                    <Check size={12} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] text-neutral-400 line-through">{task.title}</p>
                    {task.contactId && task.contactName && (
                      <Link href={`/contacts/${task.contactId}`} className="block truncate text-[12px] text-neutral-400 hover:underline">
                        {task.contactName}
                      </Link>
                    )}
                  </div>
                  {task.completedAt && <span className="shrink-0 text-[12px] text-neutral-400">Done {formatLocal(task.completedAt, "EEE MM/dd/yyyy")}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
