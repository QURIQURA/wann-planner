import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ChevronLeft, ChevronRight, ChevronDown, Pin, ArrowRightCircle, ArrowRightToLine, GripVertical, Check, CalendarDays, Trash2 } from "lucide-react";

import {
  effectiveOccurrencesOnDate,
  isOccurrenceCompleted,
  shortTimeAmPm,
  taskCategoryIds,
  shiftDate,
  todayLocalStr,
  formatLocalDate,
  koDow,
  hexToRgba,
  timeToMinutes,
  minutesToTime,
  occurrenceEndTime,
  type Task,
  type TaskCompletion,
  type Category,
  type MultipleTask,
  type MultipleTaskItem,
} from "@/lib/wann-data";
import { useChildcareSync } from "@/lib/use-childcare-sync";
import { carerLabel as namedCarerLabel, carerName } from "@/lib/carer-names";
import { formatHour, HALF_HOURS, setDateShifts, shiftsOnDate, validShift } from "@/lib/hyatt-shifts";
import { useWannDashboard } from "@/lib/use-wann-dashboard";
import { CategoryFilterBar } from "@/components/wann/CategoryFilterBar";
import { ShoppingListWidget } from "@/components/wann/ShoppingListWidget";
import { type CategoryFilter } from "@/components/wann/TaskForm";

export const Route = createFileRoute("/_authenticated/daily")({
  component: DailyFocusPage,
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({
    date: typeof search.date === "string" ? search.date : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Daily Focus · WANN Weekly OS" },
      {
        name: "description",
        content: "Today's existing Tasks, grouped and prioritized — not a new Task store, just a daily lens on the Planner.",
      },
    ],
  }),
});

/**
 * Daily Focus — a READ/ACTION view over the existing Task table, not a new
 * storage system (user's explicit principle #3). Everything here is the same
 * `tasks`/`completions`/`multiple_tasks` data and the same mutations
 * (toggleOccurrence/moveTask/setPinnedDate/updateTask) the Dashboard and
 * Widgets pages use — ticking a box or editing a Task here shows up in
 * Project/Weekly View immediately, and vice versa.
 *
 * "Pin to Daily" = Task.pinned_date (single date, no auto-expiry/unpin —
 * 2026-11-13 user decision). Top Priorities = tasks pinned to the viewed day.
 */

function ChildcareDayWidget({ date, compact = false }: { date: string; compact?: boolean }) {
  type Carer = 'Youn' | 'Lach' | 'Childcare' | 'Shared' | 'Unassigned';
  type Block = { day: number; start: number; end: number; carer: Carer };
  type Override = { date:string; start:number; end:number; carer:Carer };
  const {carerNames,weeklyOn,saveWeeklyOn,overrides,workWeeklyOn,workOverrides,ready,error,saveOverrides}=useChildcareSync();
  // Issue #23: the routine in effect on this date (dated versions), not always the base routine.
  const blocks=weeklyOn(date) as Block[];
  const [editing,setEditing] = useState<number|null>(null);
  const [draftCarer,setDraftCarer] = useState<Carer>('Unassigned');
  const [scope,setScope] = useState<'date'|'weekly'>('date');
  const day = new Date(date + 'T12:00:00').getDay();
  const defaults: Record<number, Block[]> = {
    0:[{day:0,start:8,end:20,carer:'Youn'}],
    1:[{day:1,start:8,end:20,carer:'Youn'}],
    2:[{day:2,start:8,end:20,carer:'Lach'}],
    3:[{day:3,start:8,end:14,carer:'Youn'},{day:3,start:14,end:20,carer:'Lach'}],
    4:[{day:4,start:8,end:10,carer:'Unassigned'},{day:4,start:10,end:16,carer:'Childcare'},{day:4,start:16,end:20,carer:'Unassigned'}],
    5:[{day:5,start:8,end:10,carer:'Unassigned'},{day:5,start:10,end:16,carer:'Childcare'},{day:5,start:16,end:20,carer:'Unassigned'}],
    6:[{day:6,start:8,end:20,carer:'Lach'}],
  };
  const routine = blocks.filter(b=>b.day===day).sort((a,b)=>a.start-b.start);
  const dateOverrides = overrides.filter(o=>o.date===date);
  // Issue #25: Hyatt shifts from the shift routine in effect on this date.
  const dayShifts=shiftsOnDate(date,workWeeklyOn(date),workOverrides);
  const hours = Array.from({length:24},(_,hour)=>{
    const routineCarer = routine.find(b=>b.start<=hour&&b.end>hour)?.carer ?? 'Unassigned';
    const override = dateOverrides.find(o=>o.start<=hour&&o.end>hour);
    const carer=override?.carer??routineCarer;
    const auto=carer==='Unassigned'&&dayShifts.some(w=>w.start<hour+1&&w.end>hour);
    return {day,start:hour,end:hour+1,carer:auto?'Lach' as Carer:carer,modified:!!override,auto};
  });
  const items = hours.reduce<(Block & {modified:boolean;auto:boolean})[]>((acc,h)=>{
    const last=acc[acc.length-1];
    if(last&&last.end===h.start&&last.carer===h.carer&&last.modified===h.modified&&last.auto===h.auto)last.end=h.end;
    else acc.push({...h});
    return acc;
  },[]).filter(b=>b.end>8&&b.start<20).map(b=>({...b,start:Math.max(8,b.start),end:Math.min(20,b.end)}));
  const carerLabel = (carer: Carer) => namedCarerLabel(carer, carerNames);
  const colours: Record<Carer,string> = {Youn:'#E9B46A',Lach:'#79ACD0',Childcare:'#A6B99A',Shared:'#C9B4D9',Unassigned:'#E5E7EB'};
  const updateCarer = (index:number) => {
    const target=items[index];
    if(!target)return;
    if(scope==='date'){
      const next=overrides.filter(o=>o.date!==date||o.end<=target.start||o.start>=target.end);
      for(const o of overrides.filter(o=>o.date===date&&o.start<target.end&&o.end>target.start)){
        if(o.start<target.start)next.push({...o,end:target.start});
        if(o.end>target.end)next.push({...o,start:target.end});
      }
      next.push({date,start:target.start,end:target.end,carer:draftCarer});
      void saveOverrides(next);
    }else{
      const all=blocks??Object.values(defaults).flat();
      const next:Block[]=[];
      for(const b of all){
        if(b.day!==day||b.end<=target.start||b.start>=target.end){next.push(b);continue}
        if(b.start<target.start)next.push({...b,end:target.start});
        if(b.end>target.end)next.push({...b,start:target.end});
      }
      next.push({day,start:target.start,end:target.end,carer:draftCarer});
      void saveWeeklyOn(date,next);
    }
    setEditing(null);
  };
  const revert = (index:number)=>{
    const target=items[index];
    const next=overrides.flatMap(o=>{
      if(o.date!==date||o.end<=target.start||o.start>=target.end)return [o];
      return [...(o.start<target.start?[{...o,end:target.start}]:[]),...(o.end>target.end?[{...o,start:target.end}]:[])];
    });
    void saveOverrides(next);setEditing(null);
  };
  const openEditor=(index:number)=>{setEditing(editing===index?null:index);setDraftCarer(items[index].carer);setScope('date')};
  if(compact) return <div className="space-y-2">{!ready&&<p className="text-xs">Loading childcare…</p>}{error&&<p role="alert" className="text-xs text-red-600">Sync error: {error}</p>}
    <div className="flex h-10 w-full rounded-sm bg-muted/50 relative">
      {items.map((b,i)=><div key={i} className="absolute top-0 h-full flex items-center justify-center text-[11px] text-slate-800" style={{left:`${b.start/24*100}%`,width:`${(b.end-b.start)/24*100}%`,background:b.carer==='Unassigned'?'transparent':colours[b.carer]}}>
        {/* Issue #32: unassigned time stays blank (still clickable to assign). */}
        {b.carer==='Unassigned'?<button onClick={()=>openEditor(i)} className="w-full h-full" aria-label={`Unassigned ${String(b.start).padStart(2,'0')}:00–${String(b.end).padStart(2,'0')}:00 · edit childcare`} title={`Unassigned · ${String(b.start).padStart(2,'0')}:00–${String(b.end).padStart(2,'0')}:00`}>{b.modified?<span className="text-muted-foreground">↻</span>:null}</button>
        :<button onClick={()=>openEditor(i)} className="w-full h-full truncate px-1" title="Edit childcare">{carerLabel(b.carer)}{b.auto?' · auto':''}{b.modified?' ↻':''} · {String(b.start).padStart(2,'0')}:00–{String(b.end).padStart(2,'0')}:00</button>}
      </div>)}
    </div>
    {editing!==null&&items[editing]&&<div className="border border-border rounded-lg bg-background p-3 space-y-2 relative z-20">
      <div className="flex justify-between items-center"><strong className="text-xs">{date} · {String(items[editing].start).padStart(2,'0')}:00–{String(items[editing].end).padStart(2,'0')}:00</strong><button onClick={()=>setEditing(null)} aria-label="Close">×</button></div>
      <select aria-label="Carer" value={draftCarer} onChange={e=>setDraftCarer(e.target.value as Carer)} className="w-full border border-border rounded p-2 bg-background">{(Object.keys(colours) as Carer[]).map(c=><option key={c} value={c}>{carerLabel(c)}</option>)}</select>
      <label className="flex gap-2 items-center text-xs"><input type="radio" checked={scope==='date'} onChange={()=>setScope('date')}/> This date only</label>
      <label className="flex gap-2 items-center text-xs"><input type="radio" checked={scope==='weekly'} onChange={()=>setScope('weekly')}/> Every week (routine in effect on this date)</label>
      <div className="flex gap-2 justify-end">{items[editing].modified&&<button className="border rounded px-3 py-1 text-xs" onClick={()=>revert(editing)}>Revert to routine</button>}<button className="bg-foreground text-background rounded px-4 py-1 text-xs" onClick={()=>updateCarer(editing)}>Apply</button></div>
    </div>}
  </div>;
  return <section className="card-flat p-4 space-y-2">
    <div className="flex justify-between items-center gap-2">
      <p className="label-caps">Tanji · Childcare</p>
      <Link to="/childcare" className="text-xs underline text-muted-foreground">Edit weekly schedule</Link>
    </div>
    <div className="flex min-h-12 w-full overflow-hidden rounded-sm border border-border">
      {items.map((b,i)=>b.carer==='Unassigned'?<div key={i} style={{flex:Math.max(1,b.end-b.start)}} className="min-w-0" title={`Unassigned · ${String(b.start).padStart(2,'0')}:00–${String(b.end).padStart(2,'0')}:00`}/>:<div key={i} style={{background:colours[b.carer],flex:Math.max(1,b.end-b.start)}} className="min-w-0 px-1 py-2 text-center text-[11px] text-slate-800 flex flex-col justify-center">
        <strong className="truncate">{carerLabel(b.carer)}</strong>
        <span className="text-[10px]">{String(b.start).padStart(2,'0')}:00–{String(b.end).padStart(2,'0')}:00</span>
      </div>)}
    </div>
    <p className="text-[10px] text-muted-foreground">Care responsibility · selected day · 08:00–20:00 planning window</p>
  </section>;
}


/** A distinct Hyatt row in the existing Daily Timeline frame. */
function HyattDayRow({date}:{date:string}) {
  const {carerNames,workWeeklyOn,workOverrides,ready,error,saveWorkWeeklyOn,saveWorkOverrides}=useChildcareSync();
  // Issue #25: the Hyatt shift routine in effect on this date (dated versions), not always the base one.
  const workWeekly=workWeeklyOn(date);
  const [editing,setEditing]=useState(false);
  const [start,setStart]=useState(10);
  const [end,setEnd]=useState(18);
  const [scope,setScope]=useState<'date'|'weekly'>('date');
  const [off,setOff]=useState(false);
  // The shift being edited (null = adding a new one), so Apply only touches it.
  const [original,setOriginal]=useState<{start:number;end:number}|null>(null);
  const [localError,setLocalError]=useState<string|null>(null);
  const shifts=shiftsOnDate(date,workWeekly,workOverrides);
  const day=new Date(date+'T12:00:00').getDay();
  const dateChanged=workOverrides.some(o=>o.date===date);
  const open=(shift?:{start:number;end:number})=>{setStart(shift?.start??10);setEnd(shift?.end??18);setOriginal(shift?{start:shift.start,end:shift.end}:null);setOff(false);setScope('date');setLocalError(null);setEditing(true)};
  const apply=async()=>{
    if(!off&&!validShift(start,end)){setLocalError('End must be after start.');return}
    const same=(a:{start:number;end:number})=>!!original&&a.start===original.start&&a.end===original.end;
    if(scope==='weekly'){
      // Update the recurring shift being edited and any routine shift it overlaps.
      const next=workWeekly.filter(w=>w.day!==day||(!same(w)&&(off||w.end<=start||w.start>=end)));
      if(!off)next.push({day,start,end});
      await saveWorkWeeklyOn(date,next);
    }else{
      // Change only this shift (or add a new one) and keep the date's other shifts.
      const kept=shifts.filter(s=>!same(s)).map(s=>({start:s.start,end:s.end}));
      const next=off?kept:[...kept,{start,end}];
      await saveWorkOverrides(setDateShifts(date,workWeekly,workOverrides,next));
    }
    setEditing(false);
  };
  const revert=()=>{void saveWorkOverrides(workOverrides.filter(o=>o.date!==date));setEditing(false)};
  return <div className="space-y-2">
    <div className="flex justify-between items-center gap-2">
      <span className="label-caps text-muted-foreground">{carerName('Youn', carerNames)} · Hyatt</span>
      <button type="button" onClick={()=>open()} className="text-xs underline">+ Add shift</button>
    </div>
    {!ready&&<p className="text-xs">Loading Hyatt shifts…</p>}
    {error&&<p className="text-xs text-red-600" role="alert">{error}</p>}
    <div className="relative h-10 w-full rounded-sm bg-muted/50">
      {shifts.map((shift,i)=><button key={i} type="button" onClick={()=>open(shift)}
        className="absolute top-0 h-full rounded-sm text-white text-[11px] truncate px-2"
        style={{background:'#3070C7',left:`${shift.start/24*100}%`,width:`${(shift.end-shift.start)/24*100}%`}}
        title="Edit Hyatt shift">Hyatt{dateChanged?' ↻':''} · {formatHour(shift.start)}–{formatHour(shift.end)}</button>)}
    </div>
    {editing&&<div className="relative z-20 border border-border rounded-lg p-3 space-y-2 bg-background">
      <div className="flex justify-between"><strong className="text-xs">Hyatt · {date}</strong><button onClick={()=>setEditing(false)} aria-label="Close Hyatt editor">×</button></div>
      <div className="flex items-center gap-2 text-xs"><label>From <select aria-label="Hyatt start" className="border rounded p-1 bg-background tabular-nums" value={start} onChange={e=>setStart(Number(e.target.value))}>{HALF_HOURS.filter(h=>h<24).map(h=><option key={h} value={h}>{formatHour(h)}</option>)}</select></label><label>to <select aria-label="Hyatt end" className="border rounded p-1 bg-background tabular-nums" value={end} onChange={e=>setEnd(Number(e.target.value))}>{HALF_HOURS.filter(h=>h>0).map(h=><option key={h} value={h}>{formatHour(h)}</option>)}</select></label></div>
      {original&&<label className="flex gap-2 text-xs items-center"><input type="checkbox" checked={off} onChange={e=>setOff(e.target.checked)}/> Off / remove this shift</label>}
      <label className="flex gap-2 text-xs items-center"><input type="radio" checked={scope==='date'} onChange={()=>setScope('date')}/> This date only</label>
      <label className="flex gap-2 text-xs items-center"><input type="radio" checked={scope==='weekly'} onChange={()=>setScope('weekly')}/> Every week (routine in effect on this date)</label>
      {localError&&<p role="alert" className="text-xs text-red-600">{localError}</p>}
      <div className="flex gap-2 justify-end">{dateChanged&&<button type="button" className="border rounded px-2 py-1 text-xs" onClick={revert} title="Remove every date-only change for this day">Revert day to routine</button>}<button type="button" className="rounded px-3 py-1 text-xs text-white" style={{background:'#3070C7'}} onClick={()=>void apply()}>Apply</button></div>
    </div>}
  </div>;
}

function DailyFocusPage() {
  const { user } = Route.useRouteContext() as { user: { id: string } };
  const { date: dateParam } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [date, setDate] = useState(() => dateParam ?? todayLocalStr());
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => (dateParam ?? todayLocalStr()).slice(0, 7));

  const changeDate = (next: string) => {
    setCalendarOpen(false);
    setCalendarMonth(next.slice(0, 7));
    setDate(next);
    void navigate({ search: { date: next }, replace: true });
  };

  const {
    tasksQ,
    exceptionsQ,
    completionsQ,
    multipleQ,
    widgetCtx,
    toggleOccurrence,
    moveTask,
    setPinnedDate,
    reorderPinned,
    renameTask,
    setTaskTime,
  } = useWannDashboard(user, { initialDate: date });

  // Inline date / time edits on a Today row (2026-11-13: same calendar +
  // clock inputs as a Project checklist item). Date changes always go
  // through moveTask so a recurring task's single occurrence moves via an
  // exception; time changes patch the task directly when it's a plain one.
  const changeOccDate = (task: Task, originalDate: string, effectiveTime: string | null, newDate: string) => {
    if (!newDate || newDate === originalDate) return;
    moveTask.mutate({ task, originalDate, newDate, newTime: effectiveTime });
  };
  const changeOccTime = (task: Task, originalDate: string, shownDate: string, newTime: string | null) => {
    if ((task.recurrence ?? "none") === "none") {
      setTaskTime.mutate({ id: task.id, time: newTime });
    } else if (newTime) {
      moveTask.mutate({ task, originalDate, newDate: shownDate, newTime });
    }
  };

  // Delete from Daily Detail (Issue #13) — same hard delete as the Dashboard
  // Tasks panel (taskActions.onDeleteTask), behind a confirm. Recurring and
  // PILOT-synced tasks get an extra warning in the confirm text.
  const confirmDelete = (task: Task) => {
    const lines = [`"${task.title}" 작업을 삭제할까요?`];
    if ((task.recurrence ?? "none") !== "none") {
      lines.push("반복 작업이라 이 날만이 아니라 반복 전체가 삭제돼요.");
    }
    if (isPilotSyncedTask(task)) {
      lines.push(
        "PILOT에서 연동된 작업이에요. 플래너에서만 지워지고 PILOT 주문/작업은 그대로라, 다음 연동 때 다시 생길 수 있어요.",
      );
    }
    if (confirm(lines.join("\n\n"))) widgetCtx.taskActions.onDeleteTask(task.id);
  };

  const tasks = tasksQ.data ?? [];
  const exceptions = exceptionsQ.data ?? [];
  const completions = completionsQ.data ?? [];
  const projects = multipleQ.data ?? [];
  const projectItems = widgetCtx.projectItems;
  const today = todayLocalStr();
  const isToday = date === today;

  const [filter, setFilter] = useState<CategoryFilter>({ categoryId: null, subtagId: null });

  const occurrences = useMemo(
    () => effectiveOccurrencesOnDate(tasks, exceptions, date),
    [tasks, exceptions, date],
  );

  const filtered = occurrences.filter((o) => {
    // Shopping items have their own box below (2026-11-13) — keep them out
    // of the Today lists so they don't show twice.
    if (o.task.is_shopping) return false;
    if (filter.categoryId && !taskCategoryIds(o.task).includes(filter.categoryId)) return false;
    if (filter.subtagId && o.task.subtag_id !== filter.subtagId) return false;
    return true;
  });

  const completedCount = filtered.filter((o) => isOccurrenceCompleted(o.task, o.originalDate, completions)).length;
  const pct = filtered.length > 0 ? Math.round((completedCount / filtered.length) * 100) : 0;

  // Pinned ("Top Priorities") — sorted by the user's own drag order, not by
  // date. Rendered at the top of the Today box itself (2026-11-13: user
  // asked NOT to keep this as a separate box), so build a Set to keep the
  // rest of Today's lists from also showing these same tasks twice.
  // Finished pins drop out of Top Priorities too (2026-11-13: user wants a
  // completed task to move straight to the "오늘 완료한 작업" list).
  const pinned = tasks
    .filter((t) => t.pinned_date === date && !isOccurrenceCompleted(t, date, completions))
    .slice()
    .sort((a, b) => a.pinned_order - b.pinned_order);
  const pinnedIds = new Set(pinned.map((t) => t.id));

  const timed = filtered
    .filter((o) => !!o.effectiveTime)
    .slice()
    .sort((a, b) => (a.effectiveTime ?? "").localeCompare(b.effectiveTime ?? ""));

  // Group the rest (minus anything already shown pinned) by Project — a
  // project's own occurrences stay grouped under its name; everything
  // without a multiple_task_id is "No project".
  const groups = (() => {
    const byProject = new Map<string, typeof filtered>();
    const solo: typeof filtered = [];
    for (const o of filtered) {
      if (pinnedIds.has(o.task.id)) continue;
      // Finished items leave the Today lists (2026-11-13) — they're shown
      // in the "오늘 완료한 작업" box instead, so Today reads as what's left.
      if (isOccurrenceCompleted(o.task, o.originalDate, completions)) continue;
      if (o.task.multiple_task_id) {
        const arr = byProject.get(o.task.multiple_task_id) ?? [];
        arr.push(o);
        byProject.set(o.task.multiple_task_id, arr);
      } else {
        solo.push(o);
      }
    }
    return { byProject, solo };
  })();

  // Same scope as the per-row "carry over to tomorrow" action (grouped +
  // solo, not pinned) — feeds the bulk "내일로 전체 넘기기" button.
  const incompleteCarryable = filtered.filter(
    (o) => !pinnedIds.has(o.task.id) && !isOccurrenceCompleted(o.task, o.originalDate, completions),
  );
  // Selection mode for "선택해서 내일로 넘기기" — the user picks which
  // incomplete tasks move (2026-11-13: a one-click move-everything button
  // was judged too risky). Keys are task id + occurrence date so a
  // recurring task's single occurrence is what gets selected.
  const occKey = (o: { task: Task; originalDate: string }) => `${o.task.id}-${o.originalDate}`;
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const toggleSelected = (key: string) =>
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedKeys(new Set());
  };
  const carrySelectedToTomorrow = () => {
    for (const o of incompleteCarryable) {
      if (!selectedKeys.has(occKey(o))) continue;
      moveTask.mutate({
        task: o.task,
        originalDate: o.originalDate,
        newDate: shiftDate(date, 1),
        newTime: o.effectiveTime,
      });
    }
    exitSelectMode();
  };

  // "오늘 추가된 작업" — tasks created on the viewed date whose due_date
  // doesn't fall on it (so they'd otherwise never surface here), e.g. a
  // Task jotted down today but dated for later or left undated.
  const addedToday = tasks.filter((t) => {
    if (t.is_shopping) return false;
    if (pinnedIds.has(t.id)) return false;
    if (filtered.some((o) => o.task.id === t.id)) return false;
    if (filter.categoryId && !taskCategoryIds(t).includes(filter.categoryId)) return false;
    if (filter.subtagId && t.subtag_id !== filter.subtagId) return false;
    return !!t.created_at && formatLocalDate(new Date(t.created_at)) === date;
  });

  // "오늘 완료한 작업" — everything ticked off ON the viewed date (by the
  // completion timestamp, not the due date): plain tasks via completed_at,
  // recurring ones via their per-occurrence completion rows.
  const completedOnDate: { task: Task; occurrenceDate: string }[] = (() => {
    const passesFilter = (t: Task) =>
      !t.is_shopping &&
      !(filter.categoryId && !taskCategoryIds(t).includes(filter.categoryId)) &&
      !(filter.subtagId && t.subtag_id !== filter.subtagId);
    const out: { task: Task; occurrenceDate: string }[] = [];
    for (const t of tasks) {
      if ((t.recurrence ?? "none") !== "none") continue;
      if (!t.completed || !t.completed_at) continue;
      if (formatLocalDate(new Date(t.completed_at)) !== date) continue;
      if (!passesFilter(t)) continue;
      out.push({ task: t, occurrenceDate: t.due_date ?? date });
    }
    const byId = new Map(tasks.map((t) => [t.id, t]));
    for (const c of completions) {
      if (formatLocalDate(new Date(c.completed_at)) !== date) continue;
      const t = byId.get(c.task_id);
      if (!t || !passesFilter(t)) continue;
      out.push({ task: t, occurrenceDate: c.occurrence_date });
    }
    return out.sort((a, b) => a.task.title.localeCompare(b.task.title));
  })();
  // Split by when the task was created: added today & finished today vs.
  // carried in from an earlier day and finished today.
  const createdOn = (t: Task) => (t.created_at ? formatLocalDate(new Date(t.created_at)) : null);
  const completedAddedToday = completedOnDate.filter((r) => createdOn(r.task) === date);
  const completedAddedEarlier = completedOnDate.filter((r) => createdOn(r.task) !== date);

  return (
    <div className="min-h-screen">
      <header className="border-b border-border">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 flex items-center gap-3">
          <Link to="/" className="border border-border p-2 hover:bg-muted" aria-label="Back">
            <ArrowLeft size={14} />
          </Link>
          <div>
            <p className="label-caps text-muted-foreground">WANN</p>
            <h1 className="text-lg font-light tracking-tight">Daily Focus</h1>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3 sm:px-6 py-6 space-y-6">
        {/* Date nav */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => changeDate(shiftDate(date, -1))}
            className="border border-border p-1 hover:bg-muted"
            aria-label="Previous day"
          >
            <ChevronLeft size={14} />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => { setCalendarMonth(date.slice(0, 7)); setCalendarOpen((open) => !open); }}
              aria-label="Choose date from monthly calendar"
              aria-expanded={calendarOpen}
              className="flex items-center gap-2 text-lg font-light tracking-tight hover:underline underline-offset-4"
            >
              {date} ({koDow(date)}) <CalendarDays size={17} className="text-muted-foreground" />
              {isToday && <span className="text-xs label-caps text-muted-foreground">TODAY</span>}
            </button>
            {calendarOpen && (
              <>
                <button type="button" aria-label="Close calendar" className="fixed inset-0 z-40 cursor-default" onClick={() => setCalendarOpen(false)} />
                <div className="absolute top-full left-0 mt-2 z-50 w-[min(19rem,calc(100vw-2rem))] border border-border bg-background shadow-lg p-3">
                  <div className="flex items-center justify-between mb-3">
                    <button type="button" aria-label="Previous month" className="border border-border p-1.5 hover:bg-muted" onClick={() => {
                      const [y, m] = calendarMonth.split("-").map(Number);
                      const d = new Date(y, m - 2, 1);
                      setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
                    }}><ChevronLeft size={15} /></button>
                    <strong className="text-sm font-medium">{calendarMonth}</strong>
                    <button type="button" aria-label="Next month" className="border border-border p-1.5 hover:bg-muted" onClick={() => {
                      const [y, m] = calendarMonth.split("-").map(Number);
                      const d = new Date(y, m, 1);
                      setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
                    }}><ChevronRight size={15} /></button>
                  </div>
                  <div className="grid grid-cols-7 text-center text-[11px] text-muted-foreground mb-1">
                    {["일", "월", "화", "수", "목", "금", "토"].map((day) => <span key={day} className="py-1">{day}</span>)}
                  </div>
                  <div className="grid grid-cols-7 gap-0.5">
                    {(() => {
                      const [year, month] = calendarMonth.split("-").map(Number);
                      const firstDay = new Date(year, month - 1, 1).getDay();
                      const days = new Date(year, month, 0).getDate();
                      return Array.from({ length: firstDay + days }, (_, i) => {
                        const day = i - firstDay + 1;
                        if (day < 1) return <span key={`empty-${i}`} />;
                        const value = `${calendarMonth}-${String(day).padStart(2, "0")}`;
                        return <button type="button" key={value} onClick={() => changeDate(value)}
                          aria-label={value} aria-current={value === date ? "date" : undefined}
                          className={`h-9 text-sm hover:bg-muted ${value === date ? "bg-foreground text-background hover:bg-foreground/80" : value === today ? "border border-foreground" : ""}`}>
                          {day}
                        </button>;
                      });
                    })()}
                  </div>
                  <button type="button" className="w-full mt-3 border border-border py-1.5 text-xs hover:bg-muted" onClick={() => changeDate(today)}>Today</button>
                </div>
              </>
            )}
          </div>
          <button
            onClick={() => changeDate(shiftDate(date, 1))}
            className="border border-border p-1 hover:bg-muted"
            aria-label="Next day"
          >
            <ChevronRight size={14} />
          </button>
          {!isToday && (
            <button
              onClick={() => changeDate(today)}
              className="ml-1 border border-border px-2 py-1 text-[10px] label-caps hover:bg-muted"
            >
              Today
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <div className="h-2 w-28 border border-border bg-muted overflow-hidden">
              <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs label-caps text-muted-foreground tabular-nums">
              {completedCount}/{filtered.length} ({pct}%)
            </span>
          </div>
        </div>

        <CategoryFilterBar
          categories={widgetCtx.categories}
          subtags={widgetCtx.subtags}
          tasks={tasks}
          filter={filter}
          setFilter={setFilter}
          onAddCategory={widgetCtx.taskActions.onAddCategory}
          onUpdateCategory={widgetCtx.taskActions.onUpdateCategory}
          onDeleteCategory={widgetCtx.taskActions.onDeleteCategory}
          onAddSubtag={widgetCtx.taskActions.onAddSubtag}
          onUpdateSubtag={widgetCtx.taskActions.onUpdateSubtag}
          onDeleteSubtag={widgetCtx.taskActions.onDeleteSubtag}
        />

        <section className="card-flat p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="label-caps">Timeline</p>
            <Link to="/childcare" className="text-xs underline text-muted-foreground">Edit weekly schedule</Link>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[760px] space-y-2">
              <div className="relative h-6 text-[10px] text-muted-foreground tabular-nums">
                {[0,4,8,12,16,20,24].map(h=><span key={h} className="absolute -translate-x-1/2" style={{left:`${h/24*100}%`}}>{String(h).padStart(2,'0')}:00</span>)}
              </div>
              <ChildcareDayWidget date={date} compact />
              <HyattDayRow date={date} />
              <DailyTimelineBar items={timed} categories={widgetCtx.categories} />
            </div>
          </div>
        </section>

        {/* Today's tasks (left) + a quick-glance Active Projects panel with
            inline "+ Add item" (right) — side by side so adding a project
            item doesn't require leaving this page. */}
        <div className="flex flex-col gap-6">
          <div className="space-y-6">
          <section className="card-flat p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="label-caps">Today</p>
              {incompleteCarryable.length > 0 && !selectMode && (
                <button
                  onClick={() => setSelectMode(true)}
                  className="flex items-center gap-1 border border-border px-2 py-1 text-[10px] label-caps hover:bg-muted"
                  title="미완료 작업 중 골라서 내일로 이동"
                >
                  <ArrowRightToLine size={11} />
                  선택해서 내일로
                </button>
              )}
              {selectMode && (
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    onClick={() =>
                      setSelectedKeys(
                        selectedKeys.size === incompleteCarryable.length
                          ? new Set()
                          : new Set(incompleteCarryable.map(occKey)),
                      )
                    }
                    className="border border-border px-2 py-1 text-[10px] label-caps hover:bg-muted"
                  >
                    {selectedKeys.size === incompleteCarryable.length ? "전체 해제" : "전체 선택"}
                  </button>
                  <button
                    onClick={carrySelectedToTomorrow}
                    disabled={selectedKeys.size === 0}
                    className="flex items-center gap-1 border border-foreground bg-foreground text-background px-2 py-1 text-[10px] label-caps disabled:opacity-40"
                  >
                    <ArrowRightToLine size={11} />
                    내일로 넘기기 ({selectedKeys.size})
                  </button>
                  <button
                    onClick={exitSelectMode}
                    className="border border-border px-2 py-1 text-[10px] label-caps hover:bg-muted"
                  >
                    취소
                  </button>
                </div>
              )}
            </div>
            {filtered.length === 0 && pinned.length === 0 && (
              <p className="text-xs text-muted-foreground italic">No tasks for this day</p>
            )}

            {pinned.length > 0 && (
              <PinnedList
                items={pinned}
                date={date}
                completions={completions}
                categories={widgetCtx.categories}
                projects={projects}
                onToggle={(t) => toggleOccurrence.mutate({ task: t, date })}
                onRename={(t, title) => renameTask.mutate({ id: t.id, title })}
                onUnpin={(t) => setPinnedDate.mutate({ id: t.id, date: null })}
                onReorder={(ids) => reorderPinned.mutate(ids)}
                onChangeDate={(t, d) => changeOccDate(t, t.due_date ?? date, t.due_time, d)}
                onChangeTime={(t, tm) => changeOccTime(t, t.due_date ?? date, t.due_date ?? date, tm)}
                onDelete={confirmDelete}
              />
            )}

            {[...groups.byProject.entries()].map(([projectId, occs]) => {
              const project = projects.find((p) => p.id === projectId);
              return (
                <div key={projectId}>
                  <p className="text-[10px] label-caps text-muted-foreground mb-1">{project?.name ?? "Project"}</p>
                  <div className="space-y-1">
                    {occs.map((o) => (
                      <OccRowWithCarry
                        key={`${o.task.id}-${o.originalDate}`}
                        o={o}
                        date={date}
                        completions={completions}
                        categories={widgetCtx.categories}
                        projects={projects}
                        selectMode={selectMode}
                        selected={selectedKeys.has(occKey(o))}
                        onSelect={() => toggleSelected(occKey(o))}
                        onToggle={() => toggleOccurrence.mutate({ task: o.task, date: o.originalDate })}
                        onRename={(title) => renameTask.mutate({ id: o.task.id, title })}
                        onChangeDate={(d) => changeOccDate(o.task, o.originalDate, o.effectiveTime, d)}
                        onChangeTime={(t) => changeOccTime(o.task, o.originalDate, date, t)}
                        onPin={() => setPinnedDate.mutate({ id: o.task.id, date: o.task.pinned_date === date ? null : date })}
                        onDelete={() => confirmDelete(o.task)}
                        onCarryOver={() =>
                          moveTask.mutate({
                            task: o.task,
                            originalDate: o.originalDate,
                            newDate: shiftDate(date, 1),
                            newTime: o.effectiveTime,
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              );
            })}

            {groups.solo.length > 0 && (
              <div>
                {groups.byProject.size > 0 && <p className="text-[10px] label-caps text-muted-foreground mb-1">No project</p>}
                <div className="space-y-1">
                  {groups.solo.map((o) => (
                    <OccRowWithCarry
                      key={`${o.task.id}-${o.originalDate}`}
                      o={o}
                      date={date}
                      completions={completions}
                      categories={widgetCtx.categories}
                      projects={projects}
                      selectMode={selectMode}
                      selected={selectedKeys.has(occKey(o))}
                      onSelect={() => toggleSelected(occKey(o))}
                      onToggle={() => toggleOccurrence.mutate({ task: o.task, date: o.originalDate })}
                      onRename={(title) => renameTask.mutate({ id: o.task.id, title })}
                      onChangeDate={(d) => changeOccDate(o.task, o.originalDate, o.effectiveTime, d)}
                      onChangeTime={(t) => changeOccTime(o.task, o.originalDate, date, t)}
                      onPin={() => setPinnedDate.mutate({ id: o.task.id, date: o.task.pinned_date === date ? null : date })}
                      onDelete={() => confirmDelete(o.task)}
                      onCarryOver={() =>
                        moveTask.mutate({
                          task: o.task,
                          originalDate: o.originalDate,
                          newDate: shiftDate(date, 1),
                          newTime: o.effectiveTime,
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            )}

          </section>

          {/* The viewed day's Shopping List — same widget/handlers as the
              Dashboard, just one day wide (2026-11-13). Quick-add included. */}
          <ShoppingListWidget
            anchorKey={date}
            dayOffsets={[0]}
            tasks={tasks}
            completions={completions}
            onToggle={(t, d) => toggleOccurrence.mutate({ task: t, date: d })}
            onAdd={(title, d, shoppingType, pickupDate) =>
              widgetCtx.taskActions.onAddTask({
                title,
                categoryIds: [],
                subtagId: null,
                dueDate: d,
                dueTime: null,
                endTime: null,
                recurrence: "none",
                projectId: null,
                newProject: null,
                subitems: [],
                isCritical: false,
                isShopping: true,
                shoppingType,
                pickupDate,
                stage: null,
                productLine: null,
                linkUrl: null,
              })
            }
            onReorder={(ids) => widgetCtx.taskActions.onReorderShopping(ids)}
            onDelete={confirmDelete}
            onBulkMoveOverdueToToday={(ids) => widgetCtx.taskActions.onBulkMoveShoppingOverdueToToday(ids)}
          />
          </div>

          <div className="space-y-6">
            <details className="group card-flat">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
                <span className="label-caps">Projects · 펼쳐서 보기</span>
                <ChevronDown size={16} className="text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-border p-3">
                <ActiveProjectsPanel
                  projects={projects}
                  projectItems={projectItems}
                  categories={widgetCtx.categories}
                  onAddItem={widgetCtx.projectActions.onAddItem}
                  onToggleItem={widgetCtx.projectActions.onToggleItem}
                />
              </div>
            </details>

            {/* Day log — "오늘 추가된 작업" + "오늘 완료한 작업" in ONE box
                (2026-11-13), split by a dashed rule. Both are keyed on
                what happened on the viewed date (created_at / completed_at),
                not on the due date. */}
            {(addedToday.length > 0 || completedOnDate.length > 0) && (
              <section className="card-flat p-4 space-y-3">
                <div className="space-y-1">
                  <p className="label-caps">오늘 추가된 작업</p>
                  {addedToday.length === 0 && <p className="text-xs text-muted-foreground italic">없음</p>}
                  {addedToday.map((t) => {
                    const occ = t.due_date ?? date;
                    const done = isOccurrenceCompleted(t, occ, completions);
                    return (
                      <div key={t.id} className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <OccRow
                            task={t}
                            occurrenceDate={occ}
                            done={done}
                            categories={widgetCtx.categories}
                            projects={projects}
                            onToggle={() => toggleOccurrence.mutate({ task: t, date: occ })}
                            onRename={(title) => renameTask.mutate({ id: t.id, title })}
                            onPin={() => setPinnedDate.mutate({ id: t.id, date: t.pinned_date === date ? null : date })}
                            pinned={t.pinned_date === date}
                            dateValue={t.due_date}
                            timeValue={t.due_time}
                            onChangeDate={(d) => changeOccDate(t, occ, t.due_time, d)}
                            onChangeTime={(tm) => changeOccTime(t, occ, occ, tm)}
                            onDelete={() => confirmDelete(t)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="border-t border-dashed border-border" />

                <div className="space-y-2">
                  <p className="label-caps">오늘 완료한 작업</p>
                  {completedOnDate.length === 0 && <p className="text-xs text-muted-foreground italic">없음</p>}
                  {(
                    [
                      ["오늘 추가 → 오늘 완료", completedAddedToday],
                      ["이전 추가 → 오늘 완료", completedAddedEarlier],
                    ] as const
                  ).map(([label, rows]) =>
                    rows.length === 0 ? null : (
                      <div key={label}>
                        <p className="text-[10px] label-caps text-muted-foreground mb-1">{label}</p>
                        <div className="space-y-1">
                          {rows.map(({ task: t, occurrenceDate: occ }) => (
                            <div key={`${t.id}-${occ}`} className="group flex items-center gap-2">
                              <div className="flex-1 min-w-0">
                                <OccRow
                                  task={t}
                                  occurrenceDate={occ}
                                  done
                                  categories={widgetCtx.categories}
                                  projects={projects}
                                  onToggle={() => toggleOccurrence.mutate({ task: t, date: occ })}
                                  onRename={(title) => renameTask.mutate({ id: t.id, title })}
                                />
                              </div>
                              {t.due_date && t.due_date !== date && (
                                <span className="text-[10px] text-muted-foreground tabular-nums flex-shrink-0">
                                  {t.due_date.slice(5)}
                                </span>
                              )}
                              <DeleteTaskButton onClick={() => confirmDelete(t)} />
                            </div>
                          ))}
                        </div>
                      </div>
                    ),
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

/** Simplified, read-mostly Active Projects list for the Daily Focus page —
 * the same Project rows as the Dashboard/Widgets Projects panel, but
 * trimmed to name/%/category + a quick "+ Add item" input, and with
 * completed (100%) and undated Projects left out entirely per the user's
 * request (2026-11-13). Reuses the existing projects/projectItems data —
 * no separate store. */
function ActiveProjectsPanel({
  projects,
  projectItems,
  categories,
  onAddItem,
  onToggleItem,
}: {
  projects: MultipleTask[];
  projectItems: MultipleTaskItem[];
  categories: { id: string; name: string }[];
  onAddItem: (parentId: string, title: string, date: string | null, time: string | null) => void;
  onToggleItem: (item: MultipleTaskItem) => void;
}) {
  const [input, setInput] = useState<Record<string, string>>({});
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const toggleExpanded = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const active = projects.filter((p) => {
    if (!p.date) return false;
    const children = projectItems.filter((i) => i.multiple_task_id === p.id);
    if (children.length === 0) return true;
    const pct = Math.round((children.filter((i) => i.completed).length / children.length) * 100);
    return pct !== 100;
  });

  return (
    <section className="card-flat p-4 space-y-3">
      <p className="label-caps">Projects</p>
      {active.length === 0 && <p className="text-xs text-muted-foreground italic">No active projects</p>}
      <div className="space-y-3">
        {active.map((p) => {
          const children = projectItems.filter((i) => i.multiple_task_id === p.id);
          const pct = children.length > 0 ? Math.round((children.filter((i) => i.completed).length / children.length) * 100) : null;
          const cat = p.category_id ? categories.find((c) => c.id === p.category_id) : null;
          const expanded = expandedIds.has(p.id);
          // Open items only, in date order — a "what's left" read; finished
          // items are hidden here on Daily Focus (2026-11-13), the full
          // checklist on Dashboard/Widgets still shows them.
          const sortedChildren = children
            .filter((i) => !i.completed)
            .sort((a, b) =>
              (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.title.localeCompare(b.title),
            );
          return (
            <div key={p.id} className="border-b border-border/50 pb-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleExpanded(p.id)}
                  className="text-muted-foreground p-1 -m-1 flex-shrink-0"
                  aria-label={expanded ? "Collapse" : "Expand"}
                >
                  {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                <button
                  onClick={() => toggleExpanded(p.id)}
                  className="text-sm flex-1 min-w-0 truncate text-left hover:underline"
                >
                  {p.name}
                  {pct !== null && <span className="text-muted-foreground"> · {pct}%</span>}
                </button>
                {cat && (
                  <span className="text-[10px] px-1 label-caps bg-foreground text-background flex-shrink-0">
                    {cat.name}
                  </span>
                )}
              </div>
              {pct !== null && (
                <div className="h-[2px] bg-border mt-1">
                  <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
                </div>
              )}
              {expanded && (
                <div className="pl-5 mt-1 space-y-0.5">
                  {sortedChildren.length === 0 && (
                    <p className="text-xs text-muted-foreground italic">남은 항목 없음</p>
                  )}
                  {sortedChildren.map((it) => (
                    <div key={it.id} className="flex items-center gap-2 py-0.5">
                      <button
                        onClick={() => onToggleItem(it)}
                        aria-label="Toggle"
                        className={`h-3 w-3 border border-border flex-shrink-0 ${it.completed ? "bg-foreground" : ""}`}
                      />
                      <span
                        className={`text-xs flex-1 min-w-0 truncate ${it.completed ? "line-through text-muted-foreground" : ""}`}
                      >
                        {it.title}
                      </span>
                      {it.due_date && (
                        <span className="text-[10px] text-muted-foreground tabular-nums flex-shrink-0">
                          {it.due_date.slice(5)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <input
                type="text"
                placeholder="+ Add item"
                value={input[p.id] ?? ""}
                onChange={(ev) => setInput({ ...input, [p.id]: ev.target.value })}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" && !ev.nativeEvent.isComposing) {
                    const v = (input[p.id] ?? "").trim();
                    if (v) {
                      onAddItem(p.id, v, todayLocalStr(), null);
                      setInput({ ...input, [p.id]: "" });
                    }
                  }
                }}
                className="w-full bg-transparent outline-none border-b border-border py-1 text-xs mt-1"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The pinned ("Top Priorities") list, drag-reorderable among itself — same
 * plain HTML5 drag pattern as the Shopping List widget's day columns. */
function PinnedList({
  items,
  date,
  completions,
  categories,
  projects,
  onToggle,
  onRename,
  onUnpin,
  onReorder,
  onChangeDate,
  onChangeTime,
  onDelete,
}: {
  items: Task[];
  date: string;
  completions: TaskCompletion[];
  categories: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  onToggle: (t: Task) => void;
  onRename: (t: Task, title: string) => void;
  onUnpin: (t: Task) => void;
  onReorder: (orderedIds: string[]) => void;
  onChangeDate: (t: Task, date: string) => void;
  onChangeTime: (t: Task, time: string | null) => void;
  onDelete: (t: Task) => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setOverId(null);
      return;
    }
    const ids = items.map((t) => t.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from !== -1 && to !== -1) {
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      onReorder(ids);
    }
    setDragId(null);
    setOverId(null);
  };

  return (
    <div>
      <p className="text-[10px] label-caps text-muted-foreground mb-1">Top Priorities</p>
      <div className="space-y-1">
        {items.map((t) => {
          const done = isOccurrenceCompleted(t, date, completions);
          return (
            <div
              key={t.id}
              draggable
              onDragStart={() => setDragId(t.id)}
              onDragOver={(e) => {
                e.preventDefault();
                if (overId !== t.id) setOverId(t.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDrop(t.id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
              className={`flex items-center gap-1 ${
                overId === t.id && dragId && dragId !== t.id ? "border-t-2 border-foreground" : ""
              } ${dragId === t.id ? "opacity-40" : ""}`}
            >
              <GripVertical size={11} className="text-muted-foreground flex-shrink-0 cursor-grab" />
              <div className="flex-1 min-w-0">
                <OccRow
                  task={t}
                  occurrenceDate={date}
                  done={done}
                  categories={categories}
                  projects={projects}
                  onToggle={() => onToggle(t)}
                  onRename={(title) => onRename(t, title)}
                  onUnpin={() => onUnpin(t)}
                  pinned
                  dateValue={t.due_date}
                  timeValue={t.due_time}
                  onChangeDate={(d) => onChangeDate(t, d)}
                  onChangeTime={(tm) => onChangeTime(t, tm)}
                  onDelete={() => onDelete(t)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** One occurrence row — checkbox / title / category chips / pin. Shared by
 * Top Priorities and Timeline (which don't need the carry-over action). */
function OccRow({
  task,
  occurrenceDate: _occurrenceDate,
  done,
  categories,
  projects,
  onToggle,
  onRename,
  onPin,
  onUnpin,
  pinned,
  bare = false,
  dateValue,
  timeValue,
  onChangeDate,
  onChangeTime,
  onDelete,
}: {
  task: Task;
  occurrenceDate: string;
  done: boolean;
  categories: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  onToggle: () => void;
  /** Inline click-to-rename (title only) — same pattern as a Project
   * checklist item row, replacing the old full TaskForm edit panel here
   * (2026-11-13: that box was removed from Daily Focus). */
  onRename: (title: string) => void;
  onPin?: () => void;
  onUnpin?: () => void;
  pinned?: boolean;
  bare?: boolean;
  /** Inline calendar + clock inputs (shown when onChangeDate is given) —
   * the same controls as a Project checklist item row. */
  dateValue?: string | null;
  timeValue?: string | null;
  onChangeDate?: (date: string) => void;
  onChangeTime?: (time: string | null) => void;
  /** Trash button at the row's end; the caller confirms before deleting. */
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);
  const cats = taskCategoryIds(task)
    .map((id) => categories.find((c) => c.id === id))
    .filter((c): c is { id: string; name: string } => !!c);
  const project = task.multiple_task_id ? projects.find((p) => p.id === task.multiple_task_id) : null;
  return (
    <div className={`flex items-center gap-2 py-1 ${bare ? "" : "px-1 -mx-1 border-b border-border/50"} group flex-wrap`}>
      <button
        onClick={onToggle}
        aria-label="Toggle"
        className={`h-3 w-3 border border-border flex-shrink-0 ${done ? "bg-foreground" : ""}`}
      />
      {editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(ev) => setDraft(ev.target.value)}
          onBlur={() => {
            const v = draft.trim();
            if (v && v !== task.title) onRename(v);
            setEditing(false);
          }}
          onKeyDown={(ev) => {
            if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
            if (ev.key === "Escape") {
              setDraft(task.title);
              setEditing(false);
            }
          }}
          className="text-sm flex-1 min-w-[6rem] bg-transparent outline-none border-b border-border py-0"
        />
      ) : (
        <button
          onClick={() => {
            setDraft(task.title);
            setEditing(true);
          }}
          className={`text-sm flex-1 min-w-[6rem] text-left truncate hover:underline ${done ? "line-through text-muted-foreground" : ""}`}
        >
          {task.title}
        </button>
      )}
      {!bare && project && (
        <span className="text-[10px] text-muted-foreground border-b border-border max-w-[90px] truncate">{project.name}</span>
      )}
      {onChangeDate && (
        <>
          {/* Icon-only calendar (2026-11-13: no dd/mm/yyyy text) — the real
              date input sits invisibly over the icon so a tap opens the
              native picker; the current date shows as the tooltip. */}
          <label
            className="relative inline-flex items-center justify-center h-5 w-5 text-muted-foreground hover:text-foreground cursor-pointer flex-shrink-0"
            title={dateValue ? `${dateValue} (${koDow(dateValue)})` : "날짜 설정"}
          >
            <CalendarDays size={12} />
            <input
              type="date"
              value={dateValue ?? ""}
              onChange={(ev) => onChangeDate(ev.target.value)}
              aria-label="Task date"
              className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
            />
          </label>
          <input
            type="time"
            value={timeValue ? timeValue.slice(0, 5) : ""}
            onChange={(ev) => onChangeTime?.(ev.target.value || null)}
            aria-label="Task time"
            className="bg-transparent border-b border-border text-[10px] text-muted-foreground w-[64px] flex-shrink-0"
          />
        </>
      )}
      {cats.map((c) => (
        <span key={c.id} className="text-[10px] px-1 label-caps bg-foreground text-background flex-shrink-0">
          {c.name}
        </span>
      ))}
      {(onPin || onUnpin) && (
        <button
          onClick={onUnpin ?? onPin}
          aria-label={pinned ? "Unpin" : "Pin to Daily"}
          className={`flex-shrink-0 ${pinned ? "text-foreground" : "opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground"}`}
        >
          <Pin size={12} fill={pinned ? "currentColor" : "none"} />
        </button>
      )}
      {onDelete && <DeleteTaskButton onClick={onDelete} />}
    </div>
  );
}

/** PILOT/SHCS-created Planner tasks: the order Delivery task
 * (`sync_kora_order` always sets is_delivery) and Pilot work-session
 * production tasks (kora_work_session_id). They're upserted by stable id, so
 * a later PILOT sync can bring a deleted one back. */
function isPilotSyncedTask(task: Task) {
  return task.is_delivery === true || !!task.kora_work_session_id;
}

/** Row-end delete control — faint on touch screens, hover-revealed on
 * wider screens, like the other row actions. */
function DeleteTaskButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Delete task"
      title="삭제"
      className="flex-shrink-0 p-0.5 text-muted-foreground hover:text-destructive opacity-40 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
    >
      <Trash2 size={12} />
    </button>
  );
}

/** OccRow + a "carry over to tomorrow" action, shown only for incomplete items. */
function OccRowWithCarry({
  o,
  date,
  completions,
  categories,
  projects,
  onToggle,
  onRename,
  onPin,
  onCarryOver,
  selectMode = false,
  selected = false,
  onSelect,
  onChangeDate,
  onChangeTime,
  onDelete,
}: {
  o: { task: Task; originalDate: string; effectiveTime: string | null };
  date: string;
  completions: TaskCompletion[];
  categories: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  onToggle: () => void;
  onRename: (title: string) => void;
  onPin: () => void;
  onCarryOver: () => void;
  onDelete?: () => void;
  onChangeDate?: (date: string) => void;
  onChangeTime?: (time: string | null) => void;
  /** "선택해서 내일로" mode — shows a selection box on incomplete rows
   * (in place of the per-row carry-over button). */
  selectMode?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const done = isOccurrenceCompleted(o.task, o.originalDate, completions);
  const overdue = !done && o.originalDate < date;
  const selectable = selectMode && !done;
  return (
    <div
      className={`flex items-center gap-1 ${selected ? "bg-muted" : ""}`}
      style={overdue && !selected ? { background: hexToRgba("#F87171", 0.2) } : undefined}
    >
      {selectable && (
        <button
          onClick={onSelect}
          aria-label={selected ? "Deselect" : "Select"}
          className={`h-4 w-4 border flex-shrink-0 flex items-center justify-center ${
            selected ? "border-foreground bg-foreground text-background" : "border-border text-transparent"
          }`}
        >
          <Check size={10} />
        </button>
      )}
      <div className="flex-1 min-w-0">
        <OccRow
          task={o.task}
          occurrenceDate={o.originalDate}
          done={done}
          categories={categories}
          projects={projects}
          onToggle={onToggle}
          onRename={onRename}
          onPin={onPin}
          pinned={o.task.pinned_date === date}
          dateValue={date}
          timeValue={o.effectiveTime}
          onChangeDate={onChangeDate}
          onChangeTime={onChangeTime}
          onDelete={selectMode ? undefined : onDelete}
        />
      </div>
      {!done && !selectMode && (
        <button
          onClick={onCarryOver}
          aria-label="Carry over to tomorrow"
          title="내일로 넘기기"
          className="flex-shrink-0 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 p-1"
        >
          <ArrowRightCircle size={13} />
        </button>
      )}
    </div>
  );
}

/** Horizontal hour-axis timeline — hour marks across the top, each timed
 * occurrence drawn as a bar positioned/sized by its start–end time, tinted
 * by its category colour (a plain pale fill when it has none). Matches the
 * PILOT Daily Focus mockup's timeline strip rather than a vertical list. */
function DailyTimelineBar({
  items,
  categories,
}: {
  items: { task: Task; originalDate: string; effectiveTime: string | null }[];
  categories: Category[];
}) {
  const blocks = items
    .map((o) => {
      const start = timeToMinutes(o.effectiveTime);
      if (start == null) return null;
      const endStr = occurrenceEndTime(o.task, o.effectiveTime);
      const end = endStr ? (timeToMinutes(endStr) ?? start + 60) : start + 60;
      return { o, start, end: Math.max(end, start + 15) };
    })
    .filter((b): b is { o: (typeof items)[number]; start: number; end: number } => b != null);

  // Keep the task track visible even on days with no timed tasks.

  const windowStart = 0;
  const span = 24 * 60;

  const DEFAULT_COLOR = "#F87171";

  return (
    <div className="overflow-x-auto">
      <div className="relative w-full" style={{ height: "2.5rem" }}>
        {/* Bars */}
        <div className="absolute inset-x-0 top-0 h-10 bg-muted/50">
          {blocks.map(({ o, start, end }) => {
            const color = o.task.category_id
              ? (categories.find((c) => c.id === o.task.category_id)?.color ?? DEFAULT_COLOR)
              : DEFAULT_COLOR;
            const left = ((start - windowStart) / span) * 100;
            const width = ((end - start) / span) * 100;
            return (
              <div
                key={`${o.task.id}-${o.originalDate}`}
                title={`${shortTimeAmPm(o.effectiveTime)} — ${o.task.title}`}
                className="absolute top-0 h-full flex items-center justify-center px-2 text-xs truncate"
                style={{
                  left: `${left}%`,
                  width: `${Math.max(width, 2)}%`,
                  background: hexToRgba(color, 0.22),
                  borderLeft: `2px solid ${color}`,
                }}
              >
                <span className="truncate">{o.task.title}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
