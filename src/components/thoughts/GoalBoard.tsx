import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronDown, ChevronRight } from "lucide-react";
import { displayTitle, extractLinkIds } from "@/lib/thoughts/links";
import { summarizeGoalNote, type GoalSummary } from "@/lib/thoughts/goals";
import {
  fetchNoteContents,
  noteColor,
  type ThoughtIndex,
  type ThoughtNote,
} from "@/lib/thoughts/data";

interface Props {
  noteId: string;
  /** Stored text of the open note; its [[links]] decide which notes are rolled up. */
  stored: string;
  index: ThoughtIndex;
  onOpenNote: (id: string) => void;
}

const hiddenKey = (id: string) => `thought-goalboard-hidden:${id}`;

/**
 * Progress bars + a card per linked note that has checklist items.
 * Shown automatically; renders nothing when no linked note has a checklist.
 */
export function GoalBoard({ noteId, stored, index, onOpenNote }: Props) {
  const linked = useMemo(
    () =>
      extractLinkIds(stored)
        .map((id) => index.noteById.get(id))
        .filter((n): n is ThoughtNote => !!n && !n.archived && n.id !== noteId),
    [stored, index.noteById, noteId],
  );
  const ids = linked.map((n) => n.id);
  // Refetch whenever a linked note is saved (its updated_at changes).
  const stamps = linked.map((n) => n.updated_at).join(",");
  const q = useQuery({
    queryKey: ["thought-goals", ids.join(","), stamps],
    queryFn: () => fetchNoteContents(ids),
    enabled: ids.length > 0,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(hiddenKey(noteId)) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    const v = !hidden;
    setHidden(v);
    try {
      if (v) localStorage.setItem(hiddenKey(noteId), "1");
      else localStorage.removeItem(hiddenKey(noteId));
    } catch {
      /* private mode: keep in memory only */
    }
  };

  const goals = useMemo(() => {
    const out: { note: ThoughtNote; s: GoalSummary }[] = [];
    for (const n of linked) {
      const content = q.data?.get(n.id);
      if (content === undefined) continue;
      const s = summarizeGoalNote(content);
      if (s.total > 0) out.push({ note: n, s });
    }
    return out;
  }, [linked, q.data]);

  if (!goals.length) return null;

  const done = goals.reduce((a, g) => a + g.s.done, 0);
  const total = goals.reduce((a, g) => a + g.s.total, 0);

  return (
    <section className="mt-5 border border-border bg-muted/20" aria-label="Linked goals">
      <button
        type="button"
        onClick={toggle}
        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/40"
      >
        {hidden ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
        <span className="label-caps">Progress</span>
        <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">
          {goals.length} notes · {done}/{total} done
        </span>
      </button>

      {!hidden && (
        <div className="px-3 pb-3">
          <ul className="space-y-1.5 pt-1">
            {goals.map(({ note, s }) => (
              <li key={note.id}>
                <button
                  type="button"
                  onClick={() => onOpenNote(note.id)}
                  className="grid w-full grid-cols-[minmax(4.5rem,8rem)_1fr_auto] items-center gap-2 text-left hover:opacity-80"
                >
                  <span className="truncate text-sm">{displayTitle(note)}</span>
                  <Bar percent={s.percent} color={noteColor(note.note_type)} />
                  <span className="w-[4.5rem] text-right text-[11px] tabular-nums text-muted-foreground">
                    {s.percent}% · {s.done}/{s.total}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {goals.map(({ note, s }) => (
              <button
                key={note.id}
                type="button"
                onClick={() => onOpenNote(note.id)}
                className="flex flex-col gap-2 border border-border bg-background p-3 text-left hover:bg-muted/40"
                style={{ borderTop: `3px solid ${noteColor(note.note_type)}` }}
              >
                <span className="truncate text-sm font-medium">{displayTitle(note)}</span>
                {s.summary && (
                  <span className="line-clamp-2 text-[13px] leading-snug text-foreground/80">
                    “{s.summary}”
                  </span>
                )}
                <span className="flex items-center gap-2">
                  <Bar percent={s.percent} color={noteColor(note.note_type)} />
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {s.percent}%
                  </span>
                </span>
                <span className="text-[12px] leading-snug">
                  <span className="label-caps text-muted-foreground">Next </span>
                  {s.next ?? <span className="text-muted-foreground">All done</span>}
                </span>
                <span className="mt-auto text-[11px] text-muted-foreground">
                  Edited {format(new Date(note.updated_at), "d MMM yyyy")}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Bar({ percent, color }: { percent: number; color: string }) {
  return (
    <span
      className="relative block h-2 flex-1 overflow-hidden bg-muted"
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span
        className="absolute inset-y-0 left-0"
        style={{ width: `${percent}%`, background: color }}
      />
    </span>
  );
}
