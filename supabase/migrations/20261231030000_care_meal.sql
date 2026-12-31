-- Care & Meal (Issue #62): family dinners in croijang_meal_plans (section = 'family') plus the Monday prep list.
-- Additive only: existing rows (section = 'baby') and columns are not changed. Safe to run twice.

alter table public.croijang_meal_plans add column if not exists monday_prep boolean not null default false;
alter table public.croijang_meal_plans add column if not exists eating_out boolean not null default false;
create index if not exists croijang_meal_plans_section_date_idx on public.croijang_meal_plans (section, plan_date);

create table if not exists public.croijang_meal_prep_items (
  id uuid primary key default gen_random_uuid(),
  prep_date date not null check (extract(isodow from prep_date) = 1),
  grp text not null check (grp in ('rice', 'meat', 'starch', 'other')),
  content text not null check (length(content) between 1 and 300),
  -- Set when the item comes from a menu; removed together with that menu.
  meal_id uuid references public.croijang_meal_plans(id) on delete cascade,
  ingredient text,
  for_date date,
  done boolean not null default false,
  "freeze" boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists croijang_meal_prep_items_date_idx on public.croijang_meal_prep_items (prep_date);
create index if not exists croijang_meal_prep_items_meal_idx on public.croijang_meal_prep_items (meal_id);

alter table public.croijang_meal_prep_items enable row level security;
drop policy if exists "household members only" on public.croijang_meal_prep_items;
create policy "household members only" on public.croijang_meal_prep_items for all to authenticated
  using (public.is_household_member((select auth.uid())))
  with check (public.is_household_member((select auth.uid())));
revoke all on public.croijang_meal_prep_items from anon;
grant select, insert, update, delete on public.croijang_meal_prep_items to authenticated;
grant all on public.croijang_meal_prep_items to service_role;
