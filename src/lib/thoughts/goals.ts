/**
 * Thought Library — goal rollup for linked notes.
 *
 * A note that links to other notes with checklists ("- [ ] ...") shows a
 * progress bar and a card per linked note. Everything here is derived from the
 * linked note's stored text; nothing is written back.
 *
 * Pure functions only (no imports) so they run under `node --test`.
 */

const TASK_RE = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[( |x|X)\]\s*(.*)$/;
const LINK_RE = /\[\[([^[\]\n]+?)\]\]/g;

export interface GoalSummary {
  /** Number of checklist items. */
  total: number;
  /** Number of ticked checklist items. */
  done: number;
  /** 0–100, rounded. 0 when there are no items. */
  percent: number;
  /** Text of the first unticked item, or null when all are done. */
  next: string | null;
  /** First plain-text line of the note (not a heading, list item or quote marker). */
  summary: string | null;
}

/** Plain text of a markdown line: wiki links show their alias, emphasis marks dropped. */
function plain(s: string): string {
  return s
    .replace(LINK_RE, (_w, inner: string) => {
      const i = inner.indexOf("|");
      return i === -1 ? "" : inner.slice(i + 1).trim();
    })
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function summarizeGoalNote(content: string): GoalSummary {
  let total = 0;
  let done = 0;
  let next: string | null = null;
  let summary: string | null = null;
  let inFence = false;
  for (const raw of content.split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = raw.match(TASK_RE);
    if (m) {
      total += 1;
      if (m[1] === " ") {
        if (next === null) next = plain(m[2]) || null;
      } else done += 1;
      continue;
    }
    if (summary !== null) continue;
    const line = raw.trim();
    if (!line || /^#{1,6}\s/.test(line) || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) continue;
    if (/^(?:[-*+]|\d+[.)])\s/.test(line)) continue;
    const text = plain(line.replace(/^(?:>\s*)+/, ""));
    if (text) summary = text.length > 90 ? `${text.slice(0, 90)}…` : text;
  }
  return {
    total,
    done,
    percent: total ? Math.round((done / total) * 100) : 0,
    next,
    summary,
  };
}
