import { useMemo, useState } from "react";
import { Pin, SlidersHorizontal, X } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { TypeDot } from "./bits";
import { WIKI_RE, displayTitle, isUuid } from "@/lib/thoughts/links";
import {
  NOTE_TYPES,
  isInboxNote,
  themeDescendants,
  type ThoughtIndex,
  type ThoughtNote,
} from "@/lib/thoughts/data";

export type ListView = "inbox" | "all" | "archive";
export type SortKey = "updated" | "created" | "title";

export interface NoteFilters {
  q: string;
  themeId: string;
  tagId: string;
  type: string;
  sourceId: string;
  sort: SortKey;
}
export const EMPTY_FILTERS: NoteFilters = {
  q: "",
  themeId: "",
  tagId: "",
  type: "",
  sourceId: "",
  sort: "updated",
};

/** Plain-text body for search and snippets (links shown as titles). */
export function plainText(n: ThoughtNote, index: ThoughtIndex) {
  return n.content
    .replace(WIKI_RE, (_w, inner: string) => {
      const [t, alias] = inner.split("|");
      if (alias) return alias;
      return isUuid(t) ? displayTitle(index.noteById.get(t)) : t;
    })
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/[#>*_`]|- \[[ x]\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function filterNotes(index: ThoughtIndex, view: ListView, f: NoteFilters): ThoughtNote[] {
  const q = f.q.trim().toLowerCase();
  const themeSet = f.themeId ? themeDescendants(f.themeId, index.themes) : null;
  let notes = index.notes.filter((n) => {
    if (view === "archive" ? !n.archived : n.archived) return false;
    if (view === "inbox" && !isInboxNote(n, index)) return false;
    if (themeSet && !(index.themesOfNote.get(n.id) ?? []).some((t) => themeSet.has(t)))
      return false;
    if (f.tagId && !(index.tagsOfNote.get(n.id) ?? []).includes(f.tagId)) return false;
    if (f.type === "__none" ? !!n.note_type : f.type && n.note_type !== f.type) return false;
    if (
      f.sourceId &&
      !(index.sourcesOfNote.get(n.id) ?? []).some((r) => r.source_id === f.sourceId)
    )
      return false;
    if (q) {
      const refs = (index.sourcesOfNote.get(n.id) ?? [])
        .map((r) => `${r.quote} ${r.interpretation}`)
        .join(" ");
      const hay = `${displayTitle(n)} ${plainText(n, index)} ${refs}`.toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  notes = [...notes].sort((a, b) => {
    if (f.sort === "title") return displayTitle(a).localeCompare(displayTitle(b));
    if (f.sort === "created") return b.created_at.localeCompare(a.created_at);
    return b.updated_at.localeCompare(a.updated_at);
  });
  return notes;
}

export function NoteFiltersBar({
  index,
  filters,
  onChange,
}: {
  index: ThoughtIndex;
  filters: NoteFilters;
  onChange: (f: NoteFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = [filters.themeId, filters.tagId, filters.type, filters.sourceId].filter(
    Boolean,
  ).length;
  const sel = "w-full border border-border bg-card px-1.5 py-1 text-xs";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1">
        <div className="relative flex-1">
          <input
            value={filters.q}
            onChange={(e) => onChange({ ...filters, q: e.target.value })}
            placeholder="Search title and text"
            className="w-full border border-border bg-card px-2 py-1 text-sm outline-none focus:border-foreground"
          />
          {filters.q && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, q: "" })}
              className="absolute right-1.5 top-1.5 text-muted-foreground"
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className={`relative border border-border p-1.5 hover:bg-muted ${open ? "bg-muted" : ""}`}
          aria-label="Filters"
        >
          <SlidersHorizontal size={13} />
          {active > 0 && (
            <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-foreground text-background text-[9px] flex items-center justify-center">
              {active}
            </span>
          )}
        </button>
      </div>
      {open && (
        <div className="grid grid-cols-2 gap-1">
          <select
            value={filters.themeId}
            onChange={(e) => onChange({ ...filters, themeId: e.target.value })}
            className={sel}
          >
            <option value="">Any theme</option>
            {index.themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            value={filters.tagId}
            onChange={(e) => onChange({ ...filters, tagId: e.target.value })}
            className={sel}
          >
            <option value="">Any tag</option>
            {index.tags.map((t) => (
              <option key={t.id} value={t.id}>
                #{t.name}
              </option>
            ))}
          </select>
          <select
            value={filters.type}
            onChange={(e) => onChange({ ...filters, type: e.target.value })}
            className={sel}
          >
            <option value="">Any type</option>
            {NOTE_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
            <option value="__none">No type</option>
          </select>
          <select
            value={filters.sourceId}
            onChange={(e) => onChange({ ...filters, sourceId: e.target.value })}
            className={sel}
          >
            <option value="">Any source</option>
            {index.sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <select
            value={filters.sort}
            onChange={(e) => onChange({ ...filters, sort: e.target.value as SortKey })}
            className={sel}
          >
            <option value="updated">Recently edited</option>
            <option value="created">Recently created</option>
            <option value="title">Title A–Z</option>
          </select>
          {active > 0 && (
            <button
              type="button"
              onClick={() => onChange({ ...EMPTY_FILTERS, q: filters.q, sort: filters.sort })}
              className="text-xs label-caps text-muted-foreground hover:text-foreground"
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function NoteRows({
  notes,
  index,
  activeId,
  onOpen,
  emptyText,
}: {
  notes: ThoughtNote[];
  index: ThoughtIndex;
  activeId: string | null;
  onOpen: (id: string) => void;
  emptyText: string;
}) {
  const [limit, setLimit] = useState(150);
  const shown = useMemo(() => notes.slice(0, limit), [notes, limit]);
  if (!notes.length) return <p className="px-1 py-2 text-xs text-muted-foreground">{emptyText}</p>;
  return (
    <ul>
      {shown.map((n) => {
        const snippet = plainText(n, index).slice(0, 110);
        const title = displayTitle(n);
        return (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => onOpen(n.id)}
              className={`w-full px-2 py-1.5 text-left hover:bg-muted ${n.id === activeId ? "bg-muted" : ""}`}
            >
              <span className="flex items-center gap-1.5">
                <TypeDot type={n.note_type} />
                <span
                  className={`truncate text-sm flex-1 ${n.title.trim() ? "" : "text-muted-foreground"}`}
                >
                  {title}
                </span>
                {n.pinned && <Pin size={10} className="shrink-0 text-muted-foreground" />}
              </span>
              {snippet && snippet !== title && (
                <span className="block truncate pl-3.5 text-[11px] text-muted-foreground">
                  {snippet}
                </span>
              )}
              <span className="block pl-3.5 text-[10px] text-muted-foreground/70">
                {formatDistanceToNowStrict(new Date(n.updated_at), { addSuffix: true })}
              </span>
            </button>
          </li>
        );
      })}
      {notes.length > limit && (
        <li>
          <button
            type="button"
            onClick={() => setLimit(limit + 150)}
            className="w-full py-2 text-xs label-caps text-muted-foreground hover:text-foreground"
          >
            Show more ({notes.length - limit})
          </button>
        </li>
      )}
    </ul>
  );
}
