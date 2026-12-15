-- Issue #29: editable carer display names.
-- Schedules keep the fixed carer keys (Youn, Lach, Childcare, Shared, Unassigned); this column only maps a key to the
-- name shown in the Planner app, e.g. {"Childcare":"Sage","Lach":"Lach"}. Missing keys use the app's default names.
-- pilot_availability is unchanged (it matches on keys and keeps its own labels).
alter table public.childcare_schedules
  add column if not exists carer_names jsonb not null default '{}'::jsonb;
comment on column public.childcare_schedules.carer_names is 'Display names per carer key {Youn,Lach,Childcare,Shared}; keys in schedules never change';
