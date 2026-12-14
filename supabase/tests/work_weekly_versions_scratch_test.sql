-- Scratch test for Issue #25 (work_weekly_versions in pilot_availability). Run after weekly_versions_scratch_test.sql:
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/pilot_availability_scratch_test.sql -f supabase/tests/weekly_versions_scratch_test.sql -f supabase/tests/work_weekly_versions_scratch_test.sql
\set ON_ERROR_STOP 1
\ir ../migrations/20261208030000_childcare_weekly_versions.sql
begin;
insert into auth.users values ('00000000-0000-0000-0000-000000000001') on conflict do nothing;
insert into public.integration_links values ('pilot','00000000-0000-0000-0000-000000000001') on conflict (source) do nothing;
insert into public.childcare_schedules(user_id, weekly, overrides, work_weekly, work_overrides) values ('00000000-0000-0000-0000-000000000001',
 '[{"day":4,"start":8,"end":20,"carer":"Childcare"},{"day":5,"start":8,"end":20,"carer":"Childcare"}]','[]',
 '[{"day":4,"start":10,"end":18}]',
 '[{"date":"2027-01-28","start":10,"end":18,"off":true},{"date":"2027-01-28","start":12,"end":14}]')
 on conflict (user_id) do update set weekly=excluded.weekly, overrides=excluded.overrides, work_weekly=excluded.work_weekly, work_overrides=excluded.work_overrides, weekly_versions='[]';
-- before: no versions => same output as before migration
create temp table before_out as select public.pilot_availability('2027-01-14','2027-01-29') r;
\ir ../migrations/20261214020000_hyatt_shift_versions.sql
do $$ declare r jsonb; begin
  select public.pilot_availability('2027-01-14','2027-01-29') into r;
  assert (r->'days') = ((select b.r from before_out b)->'days'), 'no versions must equal previous output';
end $$;
-- from 2027-01-18: shift moves to Friday 07:30-15:30 (Thursday no longer worked)
update public.childcare_schedules set work_weekly_versions =
 '[{"from":"2027-01-18","weekly":[{"day":5,"start":7.5,"end":15.5}]},{"from":"bad","weekly":[]},{"from":"2027-02-01","weekly":"x"}]';
do $$ declare r jsonb; d jsonb; begin
  select public.pilot_availability('2027-01-14','2027-01-29') into r;
  assert r->>'status' = 'ok', r::text;
  -- Thu 2027-01-14 (before): base Thursday 10-18 Hyatt
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-14';
  assert exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'reason'='hyatt' and s->>'start'='10:00' and s->>'end'='18:00'), d::text;
  -- Fri 2027-01-15 (before): no Hyatt
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-15';
  assert not exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'reason'='hyatt'), d::text;
  -- Thu 2027-01-21 (after): no Hyatt
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-21';
  assert not exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'reason'='hyatt'), d::text;
  -- Fri 2027-01-22 (after): Hyatt 07:30-15:30
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-22';
  assert exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'reason'='hyatt' and s->>'start'='07:30' and s->>'end'='15:30'), d::text;
  -- Thu 2027-01-28: date override still applies on top (12-14 added)
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-28';
  assert exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'reason'='hyatt' and s->>'start'='12:00' and s->>'end'='14:00' and (s->>'override')::boolean), d::text;
  raise notice 'work_weekly_versions scratch test passed';
end $$;
rollback;
