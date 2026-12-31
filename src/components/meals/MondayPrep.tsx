import { useState } from "react";
import { X } from "lucide-react";
import { PREP_GROUPS, shortDate, type PrepGroup } from "@/lib/meals/recipe";
import type { PrepItem, useMealWeek } from "@/lib/meals/use-meals";

const dow = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", timeZone: "UTC" });

/** What to prepare on Monday, in four groups: from menus with "Monday prep" ticked, plus the user's own lines. */
export function MondayPrep({
  monday,
  items,
  loading,
  error,
  week,
}: {
  monday: string;
  items: PrepItem[];
  loading: boolean;
  error: Error | null;
  week: ReturnType<typeof useMealWeek>;
}) {
  return (
    <section className="card-flat p-4 space-y-3" aria-label="Monday prep">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-medium">Monday prep</h2>
        <span className="text-xs text-muted-foreground">
          Mon {shortDate(monday)}
          {items.length > 0 && ` · ${items.filter((i) => i.done).length} of ${items.length} done`}
        </span>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          Prep 목록을 불러오지 못했어요. Care &amp; Meal SQL을 아직 실행하지 않았다면 먼저 실행해
          주세요. ({error.message})
        </p>
      ) : (
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
          {PREP_GROUPS.map((g) => (
            <div key={g.id} className="min-w-0">
              <h3 className="flex items-center gap-2 text-sm font-medium border-b border-foreground pb-1.5">
                <i className="w-2 h-2 rounded-full" style={{ background: g.color }} />
                {g.label}
              </h3>
              <ul>
                {items
                  .filter((i) => i.grp === g.id)
                  .map((i) => (
                    <li
                      key={i.id}
                      className="border-b border-border py-2 flex items-start gap-2 text-sm"
                    >
                      <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-1 accent-foreground"
                          checked={i.done}
                          onChange={(e) =>
                            week.updateItem.mutate({ id: i.id, done: e.target.checked })
                          }
                        />
                        <span
                          className={`min-w-0 break-words ${i.done ? "line-through text-muted-foreground" : ""}`}
                        >
                          {i.content}
                          {i.forDate && (
                            <span className="ml-2 text-[11px] bg-muted px-1.5 inline-block">
                              {dow(i.forDate)}
                            </span>
                          )}
                        </span>
                      </label>
                      <button
                        type="button"
                        aria-pressed={i.freeze}
                        title="냉동 보관 표시"
                        onClick={() => week.updateItem.mutate({ id: i.id, freeze: !i.freeze })}
                        className="text-[11px] px-1.5 py-0.5"
                        style={
                          i.freeze
                            ? { background: "#DCE9F5", color: "#1D4F9A" }
                            : { color: "var(--muted-foreground)", opacity: 0.6 }
                        }
                      >
                        Freeze
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${i.content}`}
                        onClick={() => week.removeItem.mutate(i.id)}
                        className="text-muted-foreground hover:text-foreground py-0.5"
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
              </ul>
              {!loading && (
                <AddItem
                  group={g.id}
                  label={g.label}
                  onAdd={(content) => week.addItem.mutateAsync({ grp: g.id, content })}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AddItem({
  group,
  label,
  onAdd,
}: {
  group: PrepGroup;
  label: string;
  onAdd: (content: string) => Promise<unknown>;
}) {
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const v = text.trim();
        if (v)
          void onAdd(v).then(
            () => setText(""),
            () => {},
          );
      }}
    >
      <input
        id={`prep-${group}`}
        aria-label={`Add to ${label}`}
        maxLength={300}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
        }}
        placeholder="+ Add item"
        className="w-full bg-transparent py-2 text-sm outline-none focus:border-b focus:border-border"
      />
    </form>
  );
}
