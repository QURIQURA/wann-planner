import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useChildcareSync } from '@/lib/use-childcare-sync';
import { effectiveCareSlots, hourShiftAt, setHourShift, type HourShift, type WorkBlock } from '@/lib/hyatt-shifts';
import { periodAnchorDate, splitPastPeriods, versionEndDate, versionIndexForDate } from '@/lib/childcare-routine';
import { todayLocalStr } from '@/lib/wann-data';
import { carerName, defaultCarerNames, editableCarers, MAX_CARER_NAME, type CarerNames } from '@/lib/carer-names';
import { MealPlanner } from '@/components/meals/MealPlanner';
import { mondayOf } from '@/lib/meals/recipe';
import { isIsoDate } from '@/lib/childcare-routine';

export const Route = createFileRoute('/_authenticated/childcare')({
 component: CareMealPage,
 validateSearch: (s: Record<string, unknown>): { tab?: 'meal'; week?: string } => ({
  tab: s.tab === 'meal' ? 'meal' : undefined,
  week: isIsoDate(s.week) ? mondayOf(s.week) : undefined,
 }),
 head: () => ({ meta: [{ title: 'Care & Meal · WANN Weekly OS' }] }),
});
/** Care & Meal (Issue #62): the weekly care routine and the family's dated menus, one tab each. */
function CareMealPage(){
 const {tab,week}=Route.useSearch();
 const navigate=Route.useNavigate();
 return <main className="mx-auto max-w-7xl p-4 md:p-8 space-y-5">
  <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
   <Link to="/" aria-label="Back to Dashboard" className="border border-border p-2 hover:bg-muted"><ArrowLeft size={14}/></Link>
   <h1 className="text-2xl font-semibold">Care &amp; Meal</h1>
   <nav aria-label="Care or Meal" className="flex border border-foreground text-sm">
    <Link to="/childcare" search={{}} aria-current={tab?undefined:'page'} className={`px-4 py-1 ${tab?'':'bg-foreground text-background'}`}>Care</Link>
    <Link to="/childcare" search={{tab:'meal'}} aria-current={tab?'page':undefined} className={`px-4 py-1 ${tab?'bg-foreground text-background':''}`}>Meal</Link>
   </nav>
  </header>
  {tab==='meal'?<MealPlanner key={week} monday={week??mondayOf(todayLocalStr())} onMondayChange={w=>void navigate({search:{tab:'meal',week:w}})}/>:<ChildcareSchedule/>}
 </main>
}
type Carer = 'Youn' | 'Lach' | 'Childcare' | 'Shared' | 'Unassigned';
type Block = { day: number; start: number; end: number; carer: Carer };
const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const colours: Record<Carer,string> = {Youn:'#E9B46A',Lach:'#79ACD0',Childcare:'#A6B99A',Shared:'#C9B4D9',Unassigned:'#E5E7EB'};
const defaults: Block[] = days.flatMap((_,day) => {
  if(day===0||day===1) return [{day,start:8,end:20,carer:'Youn' as Carer}];
  if(day===2||day===6) return [{day,start:8,end:20,carer:'Lach' as Carer}];
  if(day===3) return [{day,start:8,end:14,carer:'Youn' as Carer},{day,start:14,end:20,carer:'Lach' as Carer}];
  return [{day,start:8,end:10,carer:'Unassigned' as Carer},{day,start:10,end:16,carer:'Childcare' as Carer},{day,start:16,end:20,carer:'Unassigned' as Carer}];
});
function ChildcareSchedule(){
 const {carerNames,saveCarerNames,weekly:baseBlocks,weeklyVersions,addWeeklyVersion,deleteWeeklyVersion,workWeekly:baseShifts,workVersions,addWorkVersion,deleteWorkVersion,ready,error,saveWeekly,saveWorkWeekly}=useChildcareSync();
 // Issue #23: which routine is being edited. undefined = the one in effect today, null = base routine, date = dated version.
 const today=todayLocalStr();
 const [routinePick,setRoutinePick]=useState<string|null|undefined>(undefined);
 // Issue #27: one shared New/Delete control set; `newKind` picks Care or Hyatt.
 const [newFrom,setNewFrom]=useState('');
 const [newKind,setNewKind]=useState<'care'|'hyatt'>('care');
 const todayIdx=versionIndexForDate(today,weeklyVersions);
 const wanted=routinePick===undefined?(weeklyVersions[todayIdx]?.from??null):routinePick;
 const selIdx=wanted?weeklyVersions.findIndex(v=>v.from===wanted):-1;
 const selFrom=selIdx>=0?weeklyVersions[selIdx].from:null;
 const blocks=(selIdx>=0?weeklyVersions[selIdx].weekly:baseBlocks) as Block[];
 const saveRoutine=(next:Block[])=>selFrom?addWeeklyVersion(selFrom,next):saveWeekly(next);
 const routineLabel=(idx:number)=>{const end=versionEndDate(idx,weeklyVersions);const from=idx<0?null:weeklyVersions[idx].from;return from?`From ${from}${end?` to ${end}`:' onwards'}`:(end?`Until ${end}`:'Every week')};
 const startRoutine=()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(newFrom))return;const from=newFrom;if(newKind==='care')void addWeeklyVersion(from,blocks).then(()=>showDate(from,from,null));else void addWorkVersion(from,workWeekly).then(()=>showDate(from,null,from));setNewFrom('')};
 const removeRoutine=()=>{if(!selFrom)return;if(!window.confirm(`Delete the routine starting ${selFrom}? Those weeks go back to the previous routine.`))return;void deleteWeeklyVersion(selFrom).then(()=>{setRoutinePick(undefined);setShiftPick(undefined)})};
 // Issue #25: which Hyatt shift routine is being edited (same rules as the childcare routine, its own periods).
 const [shiftPick,setShiftPick]=useState<string|null|undefined>(undefined);
 const shiftTodayIdx=versionIndexForDate(today,workVersions);
 const shiftWanted=shiftPick===undefined?(workVersions[shiftTodayIdx]?.from??null):shiftPick;
 const shiftIdx=shiftWanted?workVersions.findIndex(v=>v.from===shiftWanted):-1;
 const shiftFrom=shiftIdx>=0?workVersions[shiftIdx].from:null;
 const workWeekly:WorkBlock[]=shiftIdx>=0?workVersions[shiftIdx].weekly:baseShifts;
 const saveShiftRoutine=(next:WorkBlock[])=>shiftFrom?addWorkVersion(shiftFrom,next):saveWorkWeekly(next);
 const shiftLabel=(idx:number)=>{const end=versionEndDate(idx,workVersions);const from=idx<0?null:workVersions[idx].from;return from?`From ${from}${end?` to ${end}`:' onwards'}`:(end?`Until ${end}`:'Every week')};
 const removeShiftRoutine=()=>{if(!shiftFrom)return;if(!window.confirm(`Delete the Hyatt shift routine starting ${shiftFrom}? Those weeks go back to the previous shifts.`))return;void deleteWorkVersion(shiftFrom).then(()=>{setRoutinePick(undefined);setShiftPick(undefined)})};
 // Issue #36: care and Hyatt views always show the periods in effect on one real date, like the Daily page.
 // `force*` names a just-created version that may not be in state yet.
 const showDate=(date:string,forceCare?:string|null,forceHyatt?:string|null)=>{const c=versionIndexForDate(date,weeklyVersions);const w=versionIndexForDate(date,workVersions);setRoutinePick(forceCare??(c<0?null:weeklyVersions[c].from));setShiftPick(forceHyatt??(w<0?null:workVersions[w].from))};
 const pickCare=(idx:number)=>showDate(periodAnchorDate(idx,weeklyVersions,today));
 const pickHyatt=(idx:number)=>showDate(periodAnchorDate(idx,workVersions,today));
 // Issue #29: carer display names (keys in the schedule never change).
 const name=(c:Carer)=>carerName(c,carerNames);
 const [namesDraft,setNamesDraft]=useState<CarerNames|null>(null);
 const saveNames=()=>{if(!namesDraft)return;void saveCarerNames(namesDraft).then(ok=>{if(ok)setNamesDraft(null)})};
 const [selected,setSelected]=useState<{day:number;hour:number}|null>(null);
 // Hyatt part of the cell editor: saved right away into the shown Hyatt period.
 const setCellShift=(mode:HourShift)=>{if(!selected)return;void saveShiftRoutine(setHourShift(workWeekly,selected.day,selected.hour,mode))};
 const [draftCarer,setDraftCarer]=useState<Carer>('Unassigned');
 const setBlocks=(updater:((prev:Block[])=>Block[])|Block[])=>{const next=typeof updater==='function'?updater(blocks):updater;void saveRoutine(next)};
 const choose=(day:number,hour:number)=>{const current=blocks.find(b=>b.day===day&&b.start<=hour&&b.end>hour);setSelected({day,hour});setDraftCarer(current?.carer??'Unassigned')};
 // Choosing a carer saves right away (no Apply button); the panel stays open for further changes.
 const apply=(carer:Carer)=>{
  if(!selected)return;
  setDraftCarer(carer);
  const {day,hour}=selected;
  setBlocks(prev=>{
   const next:Block[]=[];
   for(const b of prev){
    if(b.day!==day||b.end<=hour||b.start>=hour+1){next.push(b);continue}
    if(b.start<hour)next.push({...b,end:hour});
    if(b.end>hour+1)next.push({...b,start:hour+1});
   }
   next.push({day,start:hour,end:hour+1,carer});
   next.sort((a,b)=>a.day-b.day||a.start-b.start);
   const merged:Block[]=[];
   for(const b of next){const last=merged[merged.length-1];if(last&&last.day===b.day&&last.end===b.start&&last.carer===b.carer)last.end=b.end;else merged.push({...b})}
   return merged;
  });
 };
 const update=(index:number,patch:Partial<Block>)=>setBlocks(prev=>prev.map((b,i)=>i===index?{...b,...patch}:b));
 const add=(day:number)=>setBlocks(prev=>[...prev,{day,start:8,end:12,carer:'Unassigned'}]);
 const totals=(person:'Youn'|'Lach')=>days.reduce((sum,_,day)=>{const intervals=blocks.filter(b=>b.day===day&&b.carer!==person&&b.carer!=='Shared'&&b.carer!=='Unassigned').map(b=>[b.start,b.end]);const hours=new Set<number>();intervals.forEach(([s,e])=>{for(let h=s;h<e;h++)hours.add(h)});return sum+hours.size},0);
 return <div className="max-w-6xl space-y-5">
 {!ready&&<p className="text-sm">Loading synced childcare schedule…</p>}{error&&<p role="alert" className="text-sm text-red-600">Sync error: {error}</p>}
 <p className="text-sm text-muted-foreground">Sunday–Saturday · edit each coloured block's carer and time. Changes sync to your Supabase account.</p>
 <section className="border rounded-lg p-3 space-y-2" aria-label="Routine periods">
  <div className="flex flex-wrap gap-2 items-center text-sm"><span className="text-xs text-muted-foreground w-12">Care</span>
   {(()=>{const {visible,past}=splitPastPeriods(today,weeklyVersions,selIdx);return <>{past.length>0&&<select aria-label="Past care routines" className="border rounded-full px-2 py-1 text-xs bg-background text-muted-foreground" value="" onChange={e=>pickCare(Number(e.target.value))}><option value="" disabled>Past ({past.length})</option>{past.map(idx=><option key={idx} value={idx}>{routineLabel(idx)}</option>)}</select>}{visible.map(idx=><button type="button" key={idx} onClick={()=>pickCare(idx)} className={`rounded-full border px-3 py-1 text-xs ${idx===selIdx?'bg-foreground text-background':''}`}>{routineLabel(idx)}{idx===todayIdx?' · now':''}</button>)}</>})()}
  </div>
  <div className="flex flex-wrap gap-2 items-center text-sm"><span className="text-xs w-12" style={{color:'#3070C7'}}>Hyatt</span>
   {(()=>{const {visible,past}=splitPastPeriods(today,workVersions,shiftIdx);return <>{past.length>0&&<select aria-label="Past Hyatt routines" className="border rounded-full px-2 py-1 text-xs bg-background text-muted-foreground" value="" onChange={e=>pickHyatt(Number(e.target.value))}><option value="" disabled>Past ({past.length})</option>{past.map(idx=><option key={idx} value={idx}>{shiftLabel(idx)}</option>)}</select>}{visible.map(idx=><button type="button" key={idx} onClick={()=>pickHyatt(idx)} className={`rounded-full border px-3 py-1 text-xs ${idx===shiftIdx?'text-white':''}`} style={idx===shiftIdx?{background:'#3070C7',borderColor:'#3070C7'}:undefined}>{shiftLabel(idx)}{idx===shiftTodayIdx?' · now':''}</button>)}</>})()}
  </div>
  <div className="flex flex-wrap gap-2 items-center text-xs"><label className="flex items-center gap-2">New routine from <input aria-label="New routine start date" type="date" className="border rounded p-1 bg-background" value={newFrom} onChange={e=>setNewFrom(e.target.value)}/></label><label className="flex items-center gap-1">for <select aria-label="Routine kind" className="border rounded p-1 bg-background" value={newKind} onChange={e=>setNewKind(e.target.value as 'care'|'hyatt')}><option value="care">Care</option><option value="hyatt">Hyatt</option></select></label><button type="button" disabled={!newFrom} onClick={startRoutine} className="border rounded px-3 py-1 disabled:opacity-40">Start (copy of shown)</button>
   <span className="ml-auto flex gap-3">{selFrom&&<button type="button" onClick={removeRoutine} className="underline text-red-600">Delete care routine {selFrom}</button>}{shiftFrom&&<button type="button" onClick={removeShiftRoutine} className="underline text-red-600">Delete Hyatt routine {shiftFrom}</button>}</span></div>
  <p className="text-xs text-muted-foreground">Care and Hyatt keep their own periods; picking one also shows the other as of the same date. Showing care <strong>{routineLabel(selIdx)}</strong> and Hyatt <strong>{shiftLabel(shiftIdx)}</strong>; edits apply only to the weeks in those periods. One-off date changes are on the Daily page.</p>
 </section>
 <div className="flex flex-wrap gap-4 text-sm">{(Object.keys(colours) as Carer[]).filter(c=>c!=='Unassigned').map(c=><span key={c} className="flex items-center gap-2"><i style={{background:colours[c]}} className="w-3 h-3 rounded-sm"/>{name(c)}</span>)}<span className="flex items-center gap-2"><i style={{background:'#3070C7'}} className="w-3 h-3 rounded-sm"/>{name('Youn')} · Hyatt</span><button type="button" className="text-xs underline" onClick={()=>setNamesDraft(namesDraft?null:{...carerNames})}>{namesDraft?'Close names':'Edit carer names'}</button></div>
 {namesDraft&&<section className="border rounded-lg p-3 space-y-2" aria-label="Carer names">
  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{editableCarers.map(c=><label key={c} className="flex items-center gap-2 text-sm"><i style={{background:colours[c]}} className="w-3 h-3 rounded-sm shrink-0"/><input aria-label={`Name for ${carerName(c)}`} maxLength={MAX_CARER_NAME} className="flex-1 min-w-0 border rounded p-1 bg-background" placeholder={c==='Shared'?carerName('Shared',namesDraft):defaultCarerNames[c]} value={namesDraft[c]??''} onChange={e=>setNamesDraft({...namesDraft,[c]:e.target.value})}/></label>)}</div>
  <div className="flex gap-3 items-center text-xs"><button type="button" onClick={saveNames} className="rounded-lg bg-foreground text-background px-3 py-1">Save names</button><button type="button" className="underline" onClick={()=>setNamesDraft(null)}>Cancel</button><span className="text-muted-foreground">Leave a box empty to use the default name. Only the names change; the schedule stays the same.</span></div>
 </section>}
 <div className="overflow-x-auto"><div className="grid min-w-[780px] gap-1" style={{gridTemplateColumns:'70px repeat(7,minmax(0,1fr))'}}>
 <div className="text-xs text-muted-foreground">Time</div>{days.map(d=><div key={d} className="text-center text-xs font-semibold">{d}</div>)}
 {Array.from({length:12},(_,i)=>i+8).map(hour=><div key={hour} className="contents"><div className="text-xs text-muted-foreground py-3">{String(hour).padStart(2,'0')}:00</div>{days.map((_,day)=>{const shifts=workWeekly.filter(w=>w.day===day);const care=effectiveCareSlots(blocks.filter(b=>b.day===day),shifts,hour,hour+1)[0];const b=care??blocks.find(b=>b.day===day&&b.start<=hour&&b.end>hour);const atHyatt=shifts.some(w=>w.start<hour+1&&w.end>hour);const empty=!b||b.carer==='Unassigned';const topHyatt=shifts.some(w=>w.start<hour+0.5&&w.end>hour);const bottomHyatt=shifts.some(w=>w.start<hour+1&&w.end>hour+0.5);return <button type="button" key={day} onClick={()=>choose(day,hour)} aria-label={`${days[day]} ${hour}:00 carer: ${name(b?.carer??'Unassigned')}`} className={`rounded-sm min-h-10 text-center text-[10px] flex items-center justify-center hover:ring-2 hover:ring-foreground/40 ${empty?'border border-dashed border-foreground/10 text-muted-foreground':''} ${selected?.day===day&&selected.hour===hour?'ring-2 ring-foreground':''}`} style={{background:empty?'transparent':colours[b.carer],backgroundImage:topHyatt||bottomHyatt?`linear-gradient(to bottom, transparent 0%, transparent ${topHyatt?'0':'50%'}, #3070C7 ${topHyatt?'0':'50%'}, #3070C7 ${bottomHyatt?'100%':'50%'}, transparent ${bottomHyatt?'100%':'50%'})`:undefined,backgroundSize:'6px 100%',backgroundPosition:'right',backgroundRepeat:'no-repeat'}}>{empty?(atHyatt?'H':''):<>{name(b.carer)}{'auto' in b&&b.auto?' · auto':''}{atHyatt?' · H':''}</>}</button>})}</div>)}
 </div></div>
 {selected&&<div className="sticky bottom-3 z-20 border border-border bg-background rounded-xl p-3 shadow-xl space-y-3">
  <div className="flex items-center justify-between"><strong className="text-sm">{days[selected.day]} · {String(selected.hour).padStart(2,'0')}:00–{String(selected.hour+1).padStart(2,'0')}:00</strong><button aria-label="Close editor" onClick={()=>setSelected(null)}>×</button></div>
  <div className="flex gap-2 items-center"><span className="text-xs text-muted-foreground w-12">Carer</span><select aria-label="Choose carer" value={draftCarer} onChange={e=>apply(e.target.value as Carer)} className="flex-1 min-w-0 rounded-lg border border-border bg-background px-3 py-2">{(Object.keys(colours) as Carer[]).map(c=><option key={c} value={c}>{name(c)}</option>)}</select></div>
  <div className="flex flex-wrap gap-2 items-center"><span className="text-xs w-12" style={{color:'#3070C7'}}>Hyatt</span><div role="group" aria-label="Hyatt shift for this hour" className="flex rounded-lg overflow-hidden border" style={{borderColor:'#3070C7'}}>{([['off','Off'],['first',':00–:30'],['second',':30–:00'],['whole','Whole hour']] as [HourShift,string][]).map(([m,label])=>{const on=hourShiftAt(workWeekly,selected.day,selected.hour)===m;return <button type="button" key={m} aria-pressed={on} onClick={()=>setCellShift(m)} className="px-3 py-1.5 text-xs" style={on?{background:'#3070C7',color:'#fff'}:{color:'#3070C7'}}>{label}</button>})}</div><span className="text-xs text-muted-foreground">Unassigned hours during a Hyatt shift become {name('Lach')} automatically.</span></div>
  <p className="text-xs text-muted-foreground">Saved as soon as you choose. Carer goes to the shown care period, Hyatt to the shown Hyatt period; only this one-hour cell changes.</p>
 </div>}
 <h2 className="font-semibold">Adjust blocks</h2>
 <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{days.map((d,day)=><section key={d} className="border rounded-lg p-3 space-y-2"><div className="flex justify-between items-center"><strong>{d}</strong><button className="text-xs underline" onClick={()=>add(day)}>+ Add block</button></div>{blocks.map((b,i)=>b.day===day?<div key={i} className="flex flex-wrap items-center gap-1 rounded p-2" style={{background:colours[b.carer]+'55'}}><select aria-label="Carer" className="bg-background border rounded p-1 text-xs" value={b.carer} onChange={e=>update(i,{carer:e.target.value as Carer})}>{(Object.keys(colours) as Carer[]).map(c=><option key={c} value={c}>{name(c)}</option>)}</select><input aria-label="Start hour" className="w-14 bg-background border rounded p-1 text-xs" type="number" min="0" max="23.5" step="0.5" value={b.start} onChange={e=>update(i,{start:Number(e.target.value)})}/><span>–</span><input aria-label="End hour" className="w-14 bg-background border rounded p-1 text-xs" type="number" min="0.5" max="24" step="0.5" value={b.end} onChange={e=>update(i,{end:Number(e.target.value)})}/><button aria-label="Remove block" className="ml-auto text-xs" onClick={()=>setBlocks(prev=>prev.filter((_,j)=>j!==i))}>×</button></div>:null)}</section>)}</div>
 <p className="text-sm text-muted-foreground">Unassigned and Shared hours are excluded from available-work totals. Childcare is provisionally 10:00–16:00 Thursday and Friday; Wednesday can be changed to childcare when needed.</p>
 <button className="text-sm underline" onClick={()=>setBlocks(defaults)}>Reset to original schedule</button>
 </div>
}