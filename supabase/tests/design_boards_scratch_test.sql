-- Design boards (20261229020000): owner isolation, household rule, relation integrity, private images.
-- Run on a throwaway Postgres 16+ only, from the repository root:
--   psql "$LOCAL_DB" -v ON_ERROR_STOP=1 -f supabase/tests/design_boards_scratch_test.sql
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
begin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets(id text primary key, name text not null, public boolean default false);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema auth, storage, public to anon, authenticated;
grant all on storage.objects to authenticated;
create table public.household_members(user_id uuid primary key);
create function public.is_household_member(_user_id uuid) returns boolean language sql stable security definer
  set search_path = public as $$ select exists (select 1 from household_members where user_id = _user_id) $$;
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2'),
  ('00000000-0000-0000-0000-0000000000c3');
insert into household_members values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2');

\ir ../migrations/20261229020000_design_boards.sql
\ir ../migrations/20261229020000_design_boards.sql

create function pg_temp.ok(c boolean, m text) returns void language plpgsql as
  $$ begin if c is not true then raise exception 'FAILED: %', m; end if; end $$;
create function pg_temp.fails(q text, m text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'FAILED (was allowed): %', m;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
insert into design_moodboards(id, title, kind) values ('d0000000-0000-4000-8000-000000000001', 'A', 'MOOD');
insert into design_moodboard_items(board_id, kind, content) values ('d0000000-0000-4000-8000-000000000001', 'note', 'x');
insert into storage.objects(bucket_id, name) values ('design-board-images', '00000000-0000-0000-0000-0000000000a1/design/x.png');

-- another household member
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
select pg_temp.ok((select count(*) from design_moodboards) = 0, 'B cannot read A boards');
select pg_temp.ok((select count(*) from design_moodboard_items) = 0, 'B cannot read A items');
select pg_temp.ok((select count(*) from storage.objects) = 0, 'B cannot read A images');
select pg_temp.fails($q$insert into design_moodboard_items(board_id) values ('d0000000-0000-4000-8000-000000000001')$q$, 'item on another owner board');
select pg_temp.fails($q$insert into design_moodboards(user_id) values ('00000000-0000-0000-0000-0000000000a1')$q$, 'board as another owner');
select pg_temp.fails($q$insert into storage.objects(bucket_id, name) values ('design-board-images', '00000000-0000-0000-0000-0000000000a1/y.png')$q$, 'upload into another owner folder');

-- signed in but not in the household
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', true);
select pg_temp.fails($q$insert into design_moodboards(title) values ('C')$q$, 'non-member cannot create');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
delete from design_moodboards;
select pg_temp.ok((select count(*) from design_moodboard_items) = 0, 'items go with their board');
reset role;
select pg_temp.ok(not has_table_privilege('anon', 'public.design_moodboards', 'select'), 'anon cannot select');
select pg_temp.ok((select not public from storage.buckets where id = 'design-board-images'), 'bucket is private');
rollback;
\echo 'design boards: all checks passed'
