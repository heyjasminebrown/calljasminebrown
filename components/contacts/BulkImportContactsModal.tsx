"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { bulkImportContacts } from "@/app/(app)/contacts/actions";
import { Button, Textarea, Select, Input, Label } from "@/components/ui";
import { cn, TAG_CHIP_SELECTED, LEAD_SOURCES, fullName, RELATIONSHIP_TYPES, RELATIONSHIP_TYPE_LABELS, DEFAULT_RELATIONSHIP_TYPE, PIPELINE_STAGE_NAMES, DEFAULT_STAGE_NAME } from "@/lib/utils";
import { X, AlertTriangle, Upload, Check } from "lucide-react";
import { parseBulkContacts, type ParsedContactRow } from "@/lib/crm/bulk-import-contacts";
import type { RelationshipType, Tag } from "@/types/database";

const TEMPLATE = "First Name\tLast Name\tEmail\tPhone\tType\tStage\tDate\tSource\tTags\tNotes";
const IMPORT_BATCH_SIZE = 50;

export function BulkImportContactsModal({
  tags,
  sources,
  ownerId,
  onClose,
}: {
  tags: Tag[];
  sources: string[];
  ownerId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<{ rows: ParsedContactRow[]; unmatchedHeaders: string[] } | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [creatingTag, setCreatingTag] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [leadSource, setLeadSource] = useState("");
  const [newSource, setNewSource] = useState(false);
  // The standard sources plus any others already used on contacts.
  const sourceOptions = [...new Set([...LEAD_SOURCES, ...sources])].sort((a, b) => a.localeCompare(b));
  const [relationshipType, setRelationshipType] = useState<RelationshipType>(DEFAULT_RELATIONSHIP_TYPE);
  // "" = no stage.
  const [stageName, setStageName] = useState<string>(DEFAULT_STAGE_NAME);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{
    created: number;
    matched: number;
    failed: number;
    matchedContacts: { id: string; name: string; rowName: string }[];
    failedRows: { line: number; name: string }[];
  } | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
  }

  function handleParse() {
    setError("");
    setParsed(parseBulkContacts(text));
  }

  const validRows = parsed?.rows.filter((r) => r.errors.length === 0) ?? [];
  const invalidRows = parsed?.rows.filter((r) => r.errors.length > 0) ?? [];
  const hasSource = validRows.some((r) => r.leadSource);
  const hasTags = validRows.some((r) => r.tags.length > 0);
  const hasNotes = validRows.some((r) => r.notes);
  // Tags named in the file's Tags column, with how many rows have each.
  const fileTags = [...validRows.flatMap((r) => r.tags).reduce((m, t) => m.set(t, (m.get(t) ?? 0) + 1), new Map<string, number>())].sort(
    (a, b) => b[1] - a[1],
  );

  async function createTag() {
    if (!newTagName.trim()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from("tags")
      .insert({ owner_id: ownerId, name: newTagName.trim(), color: "#94a3b8" })
      .select("id, name")
      .single();
    if (data) {
      tags.push(data as Tag);
      setTagIds((prev) => [...prev, data.id]);
    }
    setNewTagName("");
    setCreatingTag(false);
  }

  async function handleImport() {
    if (validRows.length === 0) return;
    setSaving(true);
    setError("");
    const tagNames = tags.filter((t) => tagIds.includes(t.id)).map((t) => t.name);
    const totals = {
      created: 0,
      matched: 0,
      failed: 0,
      matchedContacts: [] as { id: string; name: string; rowName: string }[],
      failedRows: [] as { line: number; name: string }[],
    };
    let done = 0;
    setProgress(0);
    try {
      // Batches keep each server call short (serverless time limit) and
      // let the button show real progress instead of a frozen "Importing…".
      for (let i = 0; i < validRows.length; i += IMPORT_BATCH_SIZE) {
        const batch = validRows.slice(i, i + IMPORT_BATCH_SIZE);
        const outcome = await bulkImportContacts(batch, tagNames, leadSource.trim() || "CSV import", {
          relationshipType,
          stageName: stageName || null,
        });
        if (!outcome.ok) throw new Error(outcome.error);
        totals.created += outcome.created;
        totals.matched += outcome.matched;
        totals.failed += outcome.failed;
        totals.matchedContacts.push(...outcome.matchedContacts);
        totals.failedRows.push(...outcome.failedRows);
        done += batch.length;
        setProgress(done);
      }
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Something went wrong";
      setError(
        done > 0
          ? `Stopped after ${done} of ${validRows.length} rows: ${reason}. Importing the same file again is safe - existing contacts are matched, not duplicated.`
          : `Import failed: ${reason}`,
      );
      setSaving(false);
      router.refresh();
      return;
    }
    setSaving(false);
    setResult(totals);
    router.refresh();
  }

  if (result) {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
        <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
          <p className="font-serif text-xl font-semibold text-neutral-900">Import complete</p>
          <div className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto text-sm text-neutral-600">
            <p>{result.created} new contact{result.created === 1 ? "" : "s"} added</p>
            <p>{result.matched} already existed — matched by email/phone and updated{result.matched > 0 ? ":" : ""}</p>
            {result.matchedContacts.length > 0 && (
              <ul className="ml-1 space-y-0.5 pb-1">
                {result.matchedContacts.map((m) => (
                  <li key={m.id}>
                    <a href={`/contacts/${m.id}`} target="_blank" rel="noopener" className="font-medium text-[#34223a] hover:underline">
                      {m.name}
                    </a>
                    {m.rowName.toLowerCase() !== m.name.toLowerCase() && <span className="text-neutral-400"> (in your file as {m.rowName})</span>}
                  </li>
                ))}
              </ul>
            )}
            {result.failed > 0 && (
              <>
                <p className="text-amber-600">{result.failed} couldn&apos;t be matched or created:</p>
                <ul className="ml-1 text-amber-600">
                  {result.failedRows.map((f) => (
                    <li key={f.line}>
                      Row {f.line}: {f.name}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <Button onClick={onClose} className="mt-5 w-full">
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between">
          <p className="font-serif text-xl font-semibold text-neutral-900">Bulk import contacts</p>
          <button onClick={onClose} className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100">
            <X size={18} />
          </button>
        </div>
        <p className="mt-0.5 text-sm text-neutral-500">
          Upload a CSV, or paste rows straight from a spreadsheet. Anyone who already exists (matched by email or
          phone) gets updated instead of duplicated.
        </p>

        {!parsed && (
          <div className="mt-4 space-y-3">
            <input ref={fileInputRef} type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={handleFile} className="hidden" />
            <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()}>
              <Upload size={14} /> {fileName || "Choose a CSV file…"}
            </Button>
            <Textarea
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={TEMPLATE}
              className="font-mono text-xs"
            />
            <p className="text-xs text-neutral-400">
              Recognized headers: First Name, Last Name (or a single Name/Full Name column), Email, Phone, and an
              optional Date column (booking/signup/registration date &mdash; any of &ldquo;Date&rdquo;, &ldquo;Booking
              Date&rdquo;, &ldquo;Registration Date&rdquo;, &ldquo;Signup Date&rdquo;, &ldquo;Date Added&rdquo; work).
              Optional per-person columns: <b>Type</b>, <b>Stage</b>, <b>Source</b> (overrides the Source you pick
              below), <b>Tags</b> (several in one cell, separated by commas or semicolons, added on top of the tags you
              pick below) and <b>Notes</b> (saved on their timeline). Extra columns are ignored. Each row needs a name and at least an email or phone. Without a Date
              column, imported contacts are dated today &mdash; if that&apos;s wrong, re-import the same file later
              with a Date column added and existing contacts get corrected instead of duplicated.
            </p>
            <Button onClick={handleParse} disabled={!text.trim()}>
              Preview
            </Button>
          </div>
        )}

        {parsed && (
          <div className="mt-4 space-y-3">
            {parsed.unmatchedHeaders.length > 0 && (
              <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-700">
                Ignored columns (not recognized): {parsed.unmatchedHeaders.join(", ")}
              </p>
            )}

            {invalidRows.length > 0 && (
              <div className="space-y-1 rounded-xl bg-red-50 p-2.5 text-xs text-red-700">
                <p className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle size={13} /> {invalidRows.length} row(s) will be skipped
                </p>
                {invalidRows.map((r) => (
                  <p key={r.line}>
                    Row {r.line} ({fullName({ first_name: r.firstName ?? "", last_name: r.lastName }) || r.email || r.phone || "unlabeled"}):{" "}
                    {r.errors.join("; ")}
                  </p>
                ))}
              </div>
            )}

            <div className="max-h-64 overflow-y-auto rounded-xl border border-neutral-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-neutral-100 text-neutral-400">
                    <th className="px-2 py-1.5 font-medium">Name</th>
                    <th className="px-2 py-1.5 font-medium">Email</th>
                    <th className="px-2 py-1.5 font-medium">Phone</th>
                    <th className="px-2 py-1.5 font-medium">Type</th>
                    <th className="px-2 py-1.5 font-medium">Stage</th>
                    <th className="px-2 py-1.5 font-medium">Date</th>
                    {hasSource && <th className="px-2 py-1.5 font-medium">Source</th>}
                    {hasTags && <th className="px-2 py-1.5 font-medium">Tags</th>}
                    {hasNotes && <th className="px-2 py-1.5 font-medium">Notes</th>}
                  </tr>
                </thead>
                <tbody>
                  {validRows.map((r) => (
                    <tr key={r.line} className="border-b border-neutral-50 last:border-0">
                      <td className="px-2 py-1.5">{fullName({ first_name: r.firstName ?? "", last_name: r.lastName }) || "—"}</td>
                      <td className="px-2 py-1.5">{r.email ?? "—"}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{r.phone ?? "—"}</td>
                      <td className="px-2 py-1.5">
                        {r.relationshipType ? RELATIONSHIP_TYPE_LABELS[r.relationshipType] : <span className="text-neutral-300">{RELATIONSHIP_TYPE_LABELS[relationshipType]}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.stageName ?? <span className="text-neutral-300">{stageName || "No stage"}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.leadDate ? new Date(r.leadDate).toLocaleDateString() : <span className="text-neutral-300">Today</span>}
                      </td>
                      {hasSource && <td className="px-2 py-1.5">{r.leadSource ?? <span className="text-neutral-300">{leadSource || "CSV import"}</span>}</td>}
                      {hasTags && <td className="px-2 py-1.5">{r.tags.length ? r.tags.join(", ") : "—"}</td>}
                      {hasNotes && (
                        <td className="max-w-[180px] truncate px-2 py-1.5" title={r.notes ?? undefined}>
                          {r.notes ?? "—"}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <Label htmlFor="import-lead-source">Source (how did they come in?)</Label>
              {newSource ? (
                <div className="flex gap-2">
                  <Input
                    id="import-lead-source"
                    autoFocus
                    placeholder="New source name"
                    value={leadSource}
                    onChange={(e) => setLeadSource(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setNewSource(false);
                      setLeadSource("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Select
                  id="import-lead-source"
                  value={leadSource}
                  onChange={(e) => {
                    if (e.target.value === "__new__") {
                      setNewSource(true);
                      setLeadSource("");
                    } else setLeadSource(e.target.value);
                  }}
                >
                  <option value="">Pick a source…</option>
                  {sourceOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="__new__">+ New source…</option>
                </Select>
              )}
              <p className="mt-1 text-xs text-neutral-400">
                Only applied to brand-new contacts — anyone already on file keeps their original source. Rows with their own Source column use that instead. Anyone
                imported with a phone number shows up in Event calls automatically.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="import-type">Type</Label>
                <Select id="import-type" value={relationshipType} onChange={(e) => setRelationshipType(e.target.value as RelationshipType)}>
                  {RELATIONSHIP_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {RELATIONSHIP_TYPE_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="import-stage">Stage</Label>
                <Select id="import-stage" value={stageName} onChange={(e) => setStageName(e.target.value)}>
                  {PIPELINE_STAGE_NAMES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value="">No stage</option>
                </Select>
              </div>
              <p className="text-xs text-neutral-400 sm:col-span-2">
                For new contacts without a Type or Stage column in the file. Anyone already on file keeps theirs, unless
                the file sets a Type or Stage for that row.
              </p>
            </div>

            <div>
              {fileTags.length > 0 && (
                <p className="mb-2 rounded-xl bg-[#f5e6dc] px-3 py-2 text-[13px] text-[#34223a]">
                  <span className="font-semibold">Tags from your file</span> (added automatically to those rows):{" "}
                  {fileTags.map(([name, count]) => `${name} (${count})`).join(", ")}
                </p>
              )}
              <Label>
                {fileTags.length > 0 ? "Also tag everyone imported with" : "Tag everyone imported with"}{" "}
                {tagIds.length > 0 && <span className="font-normal text-neutral-400">({tagIds.length} selected)</span>}
              </Label>
              {creatingTag ? (
                <div className="flex gap-2">
                  <Input autoFocus placeholder="New tag name" value={newTagName} onChange={(e) => setNewTagName(e.target.value)} />
                  <Button type="button" size="sm" onClick={createTag}>
                    Add
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setCreatingTag(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {tags.map((t) => {
                    const on = tagIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTagIds((prev) => (on ? prev.filter((id) => id !== t.id) : [...prev, t.id]))}
                        className={cn(
                          "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium",
                          on ? `border-transparent ${TAG_CHIP_SELECTED}` : "border-neutral-200 text-neutral-600 hover:bg-neutral-50",
                        )}
                      >
                        {on && <Check size={14} />}
                        {t.name}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setCreatingTag(true)}
                    className="rounded-full border border-dashed border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-500"
                  >
                    + New tag
                  </button>
                </div>
              )}
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex gap-3">
              <Button onClick={handleImport} disabled={saving || validRows.length === 0} className="flex-1">
                {saving ? `Importing… ${progress} of ${validRows.length}` : `Import ${validRows.length} contact${validRows.length === 1 ? "" : "s"}`}
              </Button>
              <Button variant="secondary" onClick={() => setParsed(null)} disabled={saving}>
                Back
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
