-- Moodboard, Mindmap and Value Matrix for WANN (Connected Workspace, Phase 2).
-- Spec: docs/CONNECTED_WORKSPACE.md. Same table and column names as PILOT so both apps run the same
-- code; access follows WANN's own rule (owner, and only while a household member).
-- Additive only: no existing table, row, policy or bucket is changed, and no PILOT data is copied.
create table if not exists public.design_moodboards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'Untitled',
  kind text not null default 'MOOD',
  mindmap jsonb not null default '{}'::jsonb,
  matrix jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint design_moodboards_id_user_key unique (id, user_id),
  constraint design_moodboards_kind_check check (kind in ('MOOD','MIND','MATRIX'))
);
create index if not exists design_moodboards_user_idx on public.design_moodboards (user_id, created_at);

create table if not exists public.design_moodboard_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  board_id uuid not null,
  kind text not null default 'image',
  image_url text,
  content text,
  x numeric not null default 0,
  y numeric not null default 0,
  width numeric not null default 220,
  height numeric not null default 220,
  rotation numeric not null default 0,
  z_index integer not null default 0,
  color text,
  color2 text,
  shape text not null default 'rect',
  pattern text not null default 'solid',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint design_moodboard_items_board_fk foreign key (board_id, user_id)
    references public.design_moodboards(id, user_id) on delete cascade
);
create index if not exists design_moodboard_items_board_idx on public.design_moodboard_items (board_id, z_index);

do $$
declare
  t text;
begin
  foreach t in array array['design_moodboards','design_moodboard_items']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "design boards owner only" on public.%I', t);
    execute format(
      'create policy "design boards owner only" on public.%I for all to authenticated '
      'using (user_id = (select auth.uid()) and public.is_household_member((select auth.uid()))) '
      'with check (user_id = (select auth.uid()) and public.is_household_member((select auth.uid())))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Private image bucket: {user_id}/... paths, owner only. Shown through signed URLs.
insert into storage.buckets (id, name, public)
values ('design-board-images', 'design-board-images', false)
on conflict (id) do nothing;

drop policy if exists "design board images owner only" on storage.objects;
create policy "design board images owner only" on storage.objects
  for all to authenticated
  using (bucket_id = 'design-board-images' and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_household_member((select auth.uid())))
  with check (bucket_id = 'design-board-images' and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_household_member((select auth.uid())));
