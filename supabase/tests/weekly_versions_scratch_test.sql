-- Scratch test for Issue #23 (weekly_versions in pilot_availability). Run after pilot_availability_scratch_test.sql.
-- Run against an empty local Postgres: psql -v ON_ERROR_STOP=1 -f supabase/tests/pilot_availability_scratch_test.sql -f supabase/tests/weekly_versions_scratch_test.sql
\set ON_ERROR_STOP 1
\ir ../migrations/20261120010000_hyatt_shift_columns.sql
\ir ../migrations/20261120011000_hyatt_pilot_availability.sql
create table if not exists public.integration_links (source text primary key, planner_user_id uuid);
begin;
insert into auth.users values ('00000000-0000-0000-0000-000000000001') on conflict do nothing;
insert into public.integration_links values ('pilot','00000000-0000-0000-0000-000000000001');
insert into public.childcare_schedules(user_id, weekly, overrides) values ('00000000-0000-0000-0000-000000000001',
 '[{"day":1,"start":8,"end":20,"carer":"Youn"},{"day":2,"start":8,"end":20,"carer":"Lach"},{"day":5,"start":10,"end":16,"carer":"Childcare"}]','[]');
-- before: no versions => same output as before migration
create temp table before_out as select public.pilot_availability('2027-01-14','2027-01-20') r;
\ir ../migrations/20261208030000_childcare_weekly_versions.sql
do $$ declare r jsonb; begin
  select public.pilot_availability('2027-01-14','2027-01-20') into r;
  assert r = (select b.r from before_out b) or (r->'days') = ((select b.r from before_out b)->'days'), 'no versions must equal previous output';
end $$;
update public.childcare_schedules set weekly_versions =
 '[{"from":"2027-01-18","weekly":[{"day":1,"start":8,"end":18,"carer":"Childcare"},{"day":5,"start":8,"end":18,"carer":"Childcare"}]},{"from":"bad","weekly":[]},{"from":"2027-02-30","weekly":"x"}]'
 where user_id = (select planner_user_id from public.integration_links where source='pilot');
do $$ declare r jsonb; d jsonb; begin
  select public.pilot_availability('2027-01-11','2027-01-22') into r;
  assert r->>'status' = 'ok', r::text;
  -- Mon 2027-01-11 (before): base routine Youn = busy at 10:00
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-11';
  assert exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'carer'='Youn' and s->>'start'<='10:00' and s->>'end'>'10:00'), d::text;
  -- Mon 2027-01-18 (on start): Childcare 08-18
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-18';
  assert exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'carer'='Childcare' and s->>'start'='08:00' and s->>'end'>='18:00'), d::text;
  -- Tue 2027-01-19: version has no Tuesday blocks => no carer recorded (version replaces the whole week)
  select x into d from jsonb_array_elements(r->'days') x where x->>'date'='2027-01-19';
  assert not exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'carer' is not null and s->>'reason'<>'planner_task'), d::text;
  -- half-hour care block: 07:30-18:00 Childcare on Fri 2027-01-22 starts exactly at 07:30
  update public.childcare_schedules set weekly_versions = '[{"from":"2027-01-18","weekly":[{"day":5,"start":7.5,"end":18,"carer":"Childcare"}]}]';
  select x into d from jsonb_array_elements((public.pilot_availability('2027-01-22','2027-01-22'))->'days') x;
  assert exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'carer'='Childcare' and s->>'start'='07:30'), d::text;
  assert not exists (select 1 from jsonb_array_elements(d->'segments') s where s->>'carer'='Childcare' and s->>'start'<'07:30'), d::text;
  raise notice 'weekly_versions scratch test passed';
end $$;
rollback;
