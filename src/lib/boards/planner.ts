import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "./backend";

/**
 * Board node/card ↔ Planner task. Per-app file: WANN owns planner_tasks, so it reads and writes the
 * table directly (household RLS applies); PILOT goes through its edge function with the same exports.
 * Boards store task ids only. The task's state always comes from planner_tasks.
 */
/** Board tool a task comes from; part of its Planner project name. */
export type PlannerPrefix = "Moodboard" | "Mindmap" | "Value Matrix";
export interface PlannerTaskRef {
  id: string;
  title: string;
  completed: boolean;
  due_date: string | null;
  project_id: string | null;
  project_name: string | null;
}

/** Where a Planner task opens. Same app, so this is a path. */
export const plannerTaskHref = (id: string) => `/?task=${encodeURIComponent(id)}`;

const COLS = "id, title, completed, due_date, multiple_task_id";
interface Row {
  id: string;
  title: string;
  completed: boolean;
  due_date: string | null;
  multiple_task_id: string | null;
}

async function toRefs(rows: Row[]): Promise<PlannerTaskRef[]> {
  const ids = [...new Set(rows.map((r) => r.multiple_task_id).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data, error } = await supabase
      .from("planner_multiple_tasks")
      .select("id, name")
      .in("id", ids);
    if (error) throw error;
    for (const p of data ?? []) names.set(p.id, p.name);
  }
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    completed: r.completed,
    due_date: r.due_date,
    project_id: r.multiple_task_id,
    project_name: r.multiple_task_id ? (names.get(r.multiple_task_id) ?? null) : null,
  }));
}

export async function fetchPlannerTasks(ids: string[]): Promise<PlannerTaskRef[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("planner_tasks")
    .select(COLS)
    .in("id", ids.slice(0, 200));
  if (error) throw error;
  return toRefs(data ?? []);
}

export async function searchPlannerTasks(q: string): Promise<PlannerTaskRef[]> {
  let query = supabase
    .from("planner_tasks")
    .select(COLS)
    .order("completed", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(15);
  const s = q.trim().replace(/[%_\\]/g, "\\$&");
  if (s) query = query.ilike("title", `%${s}%`);
  const { data, error } = await query;
  if (error) throw error;
  return toRefs(data ?? []);
}

const TAB = { Moodboard: "MOOD", Mindmap: "MIND", "Value Matrix": "MATRIX" } as const;

/** The same origin (note, board or node) and title always gives the same task: a repeat returns it as a duplicate. */
export async function createPlannerTask(input: {
  /** The note, or the board (with node_id: one node or card in it), this task comes from. */
  note_id?: string;
  board_id?: string;
  node_id?: string;
  title: string;
  due_date?: string | null;
  notes?: string | null;
  /** 플래너 프로젝트 이름 접두어 — 마인드맵은 Mindmap, 밸류 매트릭스는 Value Matrix */
  prefix?: PlannerPrefix;
}): Promise<{ task: PlannerTaskRef; duplicate: boolean }> {
  const title = input.title.trim();
  const prefix = input.prefix ?? "Mindmap";
  const origin = input.note_id ?? input.board_id;
  if (!origin) throw new Error("A note or board is needed");
  const params = new URLSearchParams(
    input.note_id
      ? { note: input.note_id }
      : { tab: TAB[prefix], board: origin, ...(input.node_id ? { node: input.node_id } : {}) },
  );
  const path = `/thoughts?${params}`;

  // Compare by path: the app is opened from more than one address (preview and live).
  const { data: same, error: findError } = await supabase
    .from("planner_tasks")
    .select(`${COLS}, link_url`)
    .eq("title", title)
    .like("link_url", `%${origin}%`);
  if (findError) throw findError;
  const dup = (same ?? []).find((t) => t.link_url?.endsWith(path));
  if (dup) return { task: (await toRefs([dup]))[0]!, duplicate: true };

  const userId = await currentUserId();
  let name = "Thought Library";
  if (!input.note_id) {
    const { data: board } = await supabase
      .from("design_moodboards")
      .select("title")
      .eq("id", origin)
      .maybeSingle();
    name = `${prefix} — ${board?.title ?? "보드"}`;
  }
  const { data: found, error: projectError } = await supabase
    .from("planner_multiple_tasks")
    .select("id")
    .eq("user_id", userId)
    .eq("name", name)
    .limit(1);
  if (projectError) throw projectError;
  let projectId = found?.[0]?.id;
  if (!projectId) {
    const { data, error } = await supabase
      .from("planner_multiple_tasks")
      .insert({ user_id: userId, name })
      .select("id")
      .single();
    if (error) throw error;
    projectId = data.id;
  }
  const { data, error } = await supabase
    .from("planner_tasks")
    .insert({
      user_id: userId,
      title,
      notes: input.notes || null,
      due_date: input.due_date || null,
      multiple_task_id: projectId,
      link_url: window.location.origin + path,
      completed: false,
    })
    .select(COLS)
    .single();
  if (error) throw error;
  return { task: (await toRefs([data]))[0]!, duplicate: false };
}

export async function setPlannerTaskDone(id: string, completed: boolean): Promise<void> {
  const { error } = await supabase
    .from("planner_tasks")
    .update({ completed, completed_at: completed ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw error;
}
