import { useCallback, useEffect, useId, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { type WorkBlock, type WorkOverride, validateWorkBlock, validShift } from './hyatt-shifts';
import { normalizeCarerNames, type CarerNames } from './carer-names';
import { normalizeVersions, normalizeDatedVersions, removeVersion, upsertVersion, versionIndexForDate, weeklyForDate, isIsoDate, type WeeklyVersion, type DatedVersion } from './childcare-routine';
export type WorkVersion = DatedVersion<WorkBlock>;
export type Carer = 'Youn'|'Lach'|'Childcare'|'Shared'|'Unassigned';
export type CareBlock = {day:number;start:number;end:number;carer:Carer};
export type CareOverride = {date:string;start:number;end:number;carer:Carer};
export const weeklyKey='wann-childcare-weekly-v1';
export const overrideKey='wann-childcare-overrides-v1';
export type { WeeklyVersion };
export const defaultWeekly:CareBlock[]=Array.from({length:7},(_,day)=>day).flatMap(day=>day===0||day===1?[{day,start:8,end:20,carer:'Youn' as Carer}]:day===2||day===6?[{day,start:8,end:20,carer:'Lach' as Carer}]:day===3?[{day,start:8,end:14,carer:'Youn' as Carer},{day,start:14,end:20,carer:'Lach' as Carer}]:[{day,start:8,end:10,carer:'Unassigned' as Carer},{day,start:10,end:16,carer:'Childcare' as Carer},{day,start:16,end:20,carer:'Unassigned' as Carer}]);
const parse=<T,>(key:string,fallback:T):T=>{try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw) as T:fallback}catch{return fallback}};
export function useChildcareSync(){
 const subscriptionId=useId().replace(/[^a-zA-Z0-9_-]/g,'_');
 const [weekly,setWeekly]=useState<CareBlock[]>(defaultWeekly);
 const [overrides,setOverrides]=useState<CareOverride[]>([]);
 const [weeklyVersions,setWeeklyVersions]=useState<WeeklyVersion[]>([]);
 const [workWeekly,setWorkWeekly]=useState<WorkBlock[]>([]);
 const [workVersions,setWorkVersions]=useState<WorkVersion[]>([]);
 const [workOverrides,setWorkOverrides]=useState<WorkOverride[]>([]);
 const [carerNames,setCarerNames]=useState<CarerNames>({});
 const [ready,setReady]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [userId,setUserId]=useState<string|null>(null);
 useEffect(()=>{
  let active=true;
  (async()=>{
   const {data:{user}}=await supabase.auth.getUser();
   if(!active)return;
   if(!user){setError('Sign in to sync childcare');setReady(true);return}
   setUserId(user.id);
   // weekly_versions (Issue #23) / work_weekly_versions (Issue #25) may not exist until their migrations run: fall back to fewer columns.
   const cols=['weekly,overrides,work_weekly,work_overrides,weekly_versions,work_weekly_versions','weekly,overrides,work_weekly,work_overrides,weekly_versions','weekly,overrides,work_weekly,work_overrides'];
   let {data,error}=await (supabase as any).from('childcare_schedules').select(cols[0]).eq('user_id',user.id).maybeSingle();
   for(const c of cols.slice(1)){if(!(error&&/weekly_versions/.test(error.message)))break;({data,error}=await (supabase as any).from('childcare_schedules').select(c).eq('user_id',user.id).maybeSingle())}
   if(!active)return;
   // Issue #29: carer_names is read on its own so a missing column (migration not run yet) just keeps the default names.
   const names=await (supabase as any).from('childcare_schedules').select('carer_names').eq('user_id',user.id).maybeSingle();
   if(!active)return;
   if(!names.error)setCarerNames(normalizeCarerNames(names.data?.carer_names));
   if(error){setError(error.message);setReady(true);return}
   if(data){setWeekly(data.weekly);setOverrides(data.overrides);setWeeklyVersions(normalizeVersions(data.weekly_versions));setWorkWeekly(data.work_weekly??[]);setWorkVersions(normalizeDatedVersions<WorkBlock>(data.work_weekly_versions));setWorkOverrides(data.work_overrides??[]);localStorage.setItem(weeklyKey,JSON.stringify(data.weekly));localStorage.setItem(overrideKey,JSON.stringify(data.overrides))}
   else {
    const w=parse(weeklyKey,defaultWeekly),o=parse<CareOverride[]>(overrideKey,[]);
    const {error:saveError}=await (supabase as any).from('childcare_schedules').upsert({user_id:user.id,weekly:w,overrides:o,updated_at:new Date().toISOString()});
    if(!active)return;
    if(saveError)setError(saveError.message);
    setWeekly(w);setOverrides(o);
   }
   setReady(true);
  })();
  return()=>{active=false};
 },[]);
 const persist=useCallback(async(w:CareBlock[],o:CareOverride[])=>{
  if(!userId){setError('Not signed in');return}
  const {error}=await (supabase as any).from('childcare_schedules').upsert({user_id:userId,weekly:w,overrides:o,updated_at:new Date().toISOString()});
  if(error){setError(error.message);return}
  setError(null);
  localStorage.setItem(weeklyKey,JSON.stringify(w));
  localStorage.setItem(overrideKey,JSON.stringify(o));
  window.dispatchEvent(new Event('wann-childcare-changed'));
 },[userId]);
 const saveWorkWeekly=useCallback(async(next:WorkBlock[])=>{
  if(!userId){setError('Not signed in');return}
  if(!next.every(validateWorkBlock)){setError('Invalid Hyatt shift');return}
  const {error:saveError}=await (supabase as any).from('childcare_schedules').update({work_weekly:next,updated_at:new Date().toISOString()}).eq('user_id',userId);
  if(saveError){setError(saveError.message);return}
  setWorkWeekly(next);setError(null);window.dispatchEvent(new Event('wann-childcare-changed'));
 },[userId]);
 const saveWorkOverrides=useCallback(async(next:WorkOverride[])=>{
  if(!userId){setError('Not signed in');return}
  if(!next.every(o=>/^\d{4}-\d{2}-\d{2}$/.test(o.date)&&validShift(o.start,o.end))){setError('Invalid Hyatt override');return}
  const {error:saveError}=await (supabase as any).from('childcare_schedules').update({work_overrides:next,updated_at:new Date().toISOString()}).eq('user_id',userId);
  if(saveError){setError(saveError.message);return}
  setWorkOverrides(next);setError(null);window.dispatchEvent(new Event('wann-childcare-changed'));
 },[userId]);
 const saveWeeklyVersions=useCallback(async(next:WeeklyVersion[])=>{
  if(!userId){setError('Not signed in');return}
  if(!next.every(v=>isIsoDate(v.from)&&Array.isArray(v.weekly))){setError('Invalid routine start date');return}
  const sorted=normalizeVersions(next);
  const {error:saveError}=await (supabase as any).from('childcare_schedules').update({weekly_versions:sorted,updated_at:new Date().toISOString()}).eq('user_id',userId);
  if(saveError){setError(saveError.message);return}
  setWeeklyVersions(sorted);setError(null);window.dispatchEvent(new Event('wann-childcare-changed'));
 },[userId]);
 /** Routine effective on a date: latest version starting on/before it, else the base `weekly`. */
 const weeklyOn=useCallback((date:string)=>weeklyForDate(date,weekly,weeklyVersions),[weekly,weeklyVersions]);
 /** Replace the routine effective on `date` (base or that date's version) with `next`. */
 const saveWeeklyOn=useCallback(async(date:string,next:CareBlock[])=>{
  const idx=versionIndexForDate(date,weeklyVersions);
  if(idx<0){setWeekly(next);await persist(next,overrides);return}
  await saveWeeklyVersions(upsertVersion(weeklyVersions,weeklyVersions[idx].from,next));
 },[weeklyVersions,persist,overrides,saveWeeklyVersions]);
 const addWeeklyVersion=useCallback(async(from:string,copy:CareBlock[])=>saveWeeklyVersions(upsertVersion(weeklyVersions,from,copy.map(b=>({...b})))),[weeklyVersions,saveWeeklyVersions]);
 const deleteWeeklyVersion=useCallback(async(from:string)=>saveWeeklyVersions(removeVersion(weeklyVersions,from)),[weeklyVersions,saveWeeklyVersions]);
 const saveWorkVersions=useCallback(async(next:WorkVersion[])=>{
  if(!userId){setError('Not signed in');return}
  if(!next.every(v=>isIsoDate(v.from)&&Array.isArray(v.weekly)&&v.weekly.every(validateWorkBlock))){setError('Invalid Hyatt shift routine');return}
  const sorted=normalizeDatedVersions<WorkBlock>(next);
  const {error:saveError}=await (supabase as any).from('childcare_schedules').update({work_weekly_versions:sorted,updated_at:new Date().toISOString()}).eq('user_id',userId);
  if(saveError){setError(saveError.message);return}
  setWorkVersions(sorted);setError(null);window.dispatchEvent(new Event('wann-childcare-changed'));
 },[userId]);
 /** Hyatt shift routine effective on a date (Issue #25): latest version starting on/before it, else the base `work_weekly`. */
 const workWeeklyOn=useCallback((date:string)=>weeklyForDate(date,workWeekly,workVersions),[workWeekly,workVersions]);
 /** Replace the Hyatt shift routine effective on `date` (base or that date's version) with `next`. */
 const saveWorkWeeklyOn=useCallback(async(date:string,next:WorkBlock[])=>{
  const idx=versionIndexForDate(date,workVersions);
  if(idx<0){await saveWorkWeekly(next);return}
  await saveWorkVersions(upsertVersion(workVersions,workVersions[idx].from,next));
 },[workVersions,saveWorkWeekly,saveWorkVersions]);
 const addWorkVersion=useCallback(async(from:string,copy:WorkBlock[])=>saveWorkVersions(upsertVersion(workVersions,from,copy.map(b=>({...b})))),[workVersions,saveWorkVersions]);
 const deleteWorkVersion=useCallback(async(from:string)=>saveWorkVersions(removeVersion(workVersions,from)),[workVersions,saveWorkVersions]);
 const saveCarerNames=useCallback(async(next:CarerNames)=>{
  if(!userId){setError('Not signed in');return false}
  const clean=normalizeCarerNames(next);
  const {error:saveError}=await (supabase as any).from('childcare_schedules').update({carer_names:clean,updated_at:new Date().toISOString()}).eq('user_id',userId);
  if(saveError){setError(/carer_names/.test(saveError.message)?'Carer names need the database update (Issue #29 SQL) before they can be saved':saveError.message);return false}
  setCarerNames(clean);setError(null);window.dispatchEvent(new Event('wann-childcare-changed'));return true;
 },[userId]);
 const saveWeekly=useCallback(async(next:CareBlock[])=>{setWeekly(next);await persist(next,overrides)},[persist,overrides]);
 const saveOverrides=useCallback(async(next:CareOverride[])=>{setOverrides(next);await persist(weekly,next)},[persist,weekly]);
 useEffect(()=>{
  if(!userId)return;
  const channel=supabase.channel('childcare-'+userId+'-'+subscriptionId).on('postgres_changes',{event:'*',schema:'public',table:'childcare_schedules',filter:'user_id=eq.'+userId},(payload:any)=>{
   const row=payload.new;
   if(row?.weekly&&row?.overrides){setWeekly(row.weekly);setOverrides(row.overrides);setWeeklyVersions(normalizeVersions(row.weekly_versions));setWorkWeekly(row.work_weekly??[]);setWorkVersions(normalizeDatedVersions<WorkBlock>(row.work_weekly_versions));setWorkOverrides(row.work_overrides??[]);if(row.carer_names!==undefined)setCarerNames(normalizeCarerNames(row.carer_names));localStorage.setItem(weeklyKey,JSON.stringify(row.weekly));localStorage.setItem(overrideKey,JSON.stringify(row.overrides))}
  }).subscribe();
  return()=>{void supabase.removeChannel(channel)};
 },[userId,subscriptionId]);
 return {carerNames,saveCarerNames,workVersions,workWeeklyOn,saveWorkWeeklyOn,addWorkVersion,deleteWorkVersion,weekly,weeklyVersions,weeklyOn,saveWeeklyOn,addWeeklyVersion,deleteWeeklyVersion,overrides,workWeekly,workOverrides,ready,error,saveWeekly,saveOverrides,saveWorkWeekly,saveWorkOverrides};
}
