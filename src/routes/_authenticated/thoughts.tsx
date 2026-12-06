import { createFileRoute } from "@tanstack/react-router";
import {
  ThoughtLibrary,
  type LibrarySearch,
  type LibraryView,
} from "@/components/thoughts/ThoughtLibrary";

const VIEWS: LibraryView[] = ["inbox", "all", "themes", "graph", "sources", "archive"];
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/**
 * Thought Library — personal knowledge notes, themes, sources and links
 * (wann-planner Issue #17). Lives under the existing `_authenticated` guard.
 */
export const Route = createFileRoute("/_authenticated/thoughts")({
  validateSearch: (s: Record<string, unknown>): LibrarySearch => ({
    view: VIEWS.includes(s.view as LibraryView) ? (s.view as LibraryView) : undefined,
    note: str(s.note),
    theme: str(s.theme),
    source: str(s.source),
    focus: str(s.focus),
  }),
  head: () => ({ meta: [{ title: "Thought Library · WANN" }] }),
  component: ThoughtsPage,
});

function ThoughtsPage() {
  const search = Route.useSearch();
  return <ThoughtLibrary search={search} />;
}
