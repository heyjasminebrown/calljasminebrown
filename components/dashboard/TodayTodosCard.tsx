"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, ListTodo } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { setTasksDueDate } from "@/app/(app)/today-actions";
import { isTaskDueNow, taskDueLabel } from "@/lib/crm/today-v1";
import { TODAY_CARD } from "@/components/dashboard/today-home-layout";
import { formatLocal } from "@/lib/format-time";
import { cn } from "@/lib/utils";
import type { WorklistTask } from "@/lib/data/today";

const DAY = 86_400_000;
// A calendar day (YYYY-MM-DD) in her time zone, `offset` days from today.
const dayFromToday = (offset: number) => formatLocal(new Date(Date.now() + offset * DAY), "yyyy-MM-dd");
// Next Monday (or the Monday after, if today is Monday).
function nextMonday() {
  const dow = Number(formatLocal(new Date(), "i")); // 1 = Mon ... 7 = Sun
  return dayFromToday(dow === 1 ? 7 : 8 - dow);
}

// Quick picks plus any date. Used for one to-do or for "Move all".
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
  const chip = "rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";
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
        <button type="button" disabled={busy || !custom} onClick={() => onPick(custom)} className={cn(chip, "border-transparent bg-[#34223a] text-white hover:bg-[#34223a]")}>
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

export function TodayTodosCard({ tasks }: { tasks: WorklistTask[] }) {
  const router = useRouter();
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const [showUpcoming, setShowUpcoming] = useState(false);

  const open = tasks.filter((task) => !doneIds.has(task.id));
  const dueNow = open.filter((t) => isTaskDueNow(t.dueAt));
  const upcoming = open.filter((t) => !isTaskDueNow(t.dueAt));
  const shown = showUpcoming ? [...dueNow, ...upcoming] : dueNow;

  async function toggleComplete(task: WorklistTask) {
    setError("");
    const supabase = createClient();
    const { error: updateError } = await supabase.from("tasks").update({ completed_at: new Date().toISOString() }).eq("id", task.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDoneIds((prev) => new Set(prev).add(task.id));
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

  return (
    <section data-today-home="todos" className={cn("h-full overflow-hidden", TODAY_CARD)}>
      <div className="flex items-center gap-2 px-4 pt-4 sm:px-5">
        <ListTodo size={16} strokeWidth={1.7} className="text-[#34223a]" />
        <h2 className="text-[15px] font-semibold text-neutral-900">To Dos</h2>
        {dueNow.length > 1 && editing !== "all" && (
          <button type="button" onClick={() => setEditing("all")} className="ml-auto text-[13px] font-medium text-[#34223a]">
            Move all to…
          </button>
        )}
      </div>
      {editing === "all" && (
        <div className="px-4 sm:px-5">
          <p className="mt-2 text-[13px] text-neutral-500">Move all {dueNow.length} to-dos due now to:</p>
          <DuePicker current={null} busy={busy} allowClear={false} onClose={() => setEditing(null)} onPick={(d) => void move(dueNow.map((t) => t.id), d)} />
        </div>
      )}
      {error && <p className="px-5 pt-2 text-[13px] text-red-600">{error}</p>}
      {shown.length === 0 ? (
        <p className="px-4 py-5 text-[14px] text-neutral-400 sm:px-5">{upcoming.length ? "Nothing due today." : "Nothing on the list right now."}</p>
      ) : (
        <ul className="mt-1">
          {shown.map((task, i) => {
            const due = taskDueLabel(task.dueAt);
            const overdue = due?.startsWith("Overdue");
            return (
              <li key={task.id} className={cn("px-4 py-3.5 sm:px-5", i > 0 && "border-t border-[#ddd7da]/80")}>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void toggleComplete(task)}
                    aria-label={`Complete ${task.title}`}
                    className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border border-neutral-300 bg-white"
                  >
                    <Check size={12} className="opacity-0" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] text-neutral-800">{task.title}</p>
                    {task.contactName && <p className="truncate text-[12px] text-neutral-400">{task.contactName}</p>}
                  </div>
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
                    {due ? (due === "Today" ? "Due today" : due) : "Add date"}
                  </button>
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
    </section>
  );
}
