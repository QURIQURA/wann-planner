-- Thought Library (wann-planner Issue #17)
-- Personal knowledge notes, themes, tags, ID-based bidirectional links and
-- sources. Planner-only; touches no existing table. Every row is owned by one
-- auth user and is only visible to that user (and only while they are a
-- household member). Join rows carry user_id and use composite foreign keys so
-- a row can never point at another user's note/theme/tag/source.
--
-- Future AI features must write to separate tables (e.g. thought_ai_*) and
-- never overwrite thought_notes.content, so the user's original text is kept.

create table if not exists public.thought_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '',
  content text not null default '',
  note_type text,
  pinned boolean not null default false,
  archived boolean not null default false,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint thought_notes_id_user_key unique (id, user_id),
  constraint thought_notes_type_check check (
    note_type is null or note_type in ('free_thought','experience','emotion','concept','question','insight','source')
  ),
  constraint thought_notes_title_len check (length(title) <= 500)
);
create index if not exists thought_notes_user_updated_idx on public.thought_notes (user_id, updated_at desc);

create table if not exists public.thought_themes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  parent_id uuid,
  representative_note_id uuid references public.thought_notes(id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint thought_themes_id_user_key unique (id, user_id),
  constraint thought_themes_name_check check (length(btrim(name)) between 1 and 200),
  constraint thought_themes_parent_not_self check (parent_id is null or parent_id <> id),
  constraint thought_themes_parent_fk foreign key (parent_id) references public.thought_themes(id) on delete set null
);
create index if not exists thought_themes_user_idx on public.thought_themes (user_id);
create index if not exists thought_themes_parent_idx on public.thought_themes (parent_id);

create table if not exists public.thought_note_themes (
  user_id uuid not null default auth.uid(),
  note_id uuid not null,
  theme_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (note_id, theme_id),
  foreign key (note_id, user_id) references public.thought_notes(id, user_id) on delete cascade,
  foreign key (theme_id, user_id) references public.thought_themes(id, user_id) on delete cascade
);
create index if not exists thought_note_themes_theme_idx on public.thought_note_themes (theme_id);

create table if not exists public.thought_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  constraint thought_tags_id_user_key unique (id, user_id),
  constraint thought_tags_name_check check (length(btrim(name)) between 1 and 100)
);
create unique index if not exists thought_tags_user_name_key on public.thought_tags (user_id, lower(name));

create table if not exists public.thought_note_tags (
  user_id uuid not null default auth.uid(),
  note_id uuid not null,
  tag_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (note_id, tag_id),
  foreign key (note_id, user_id) references public.thought_notes(id, user_id) on delete cascade,
  foreign key (tag_id, user_id) references public.thought_tags(id, user_id) on delete cascade
);
create index if not exists thought_note_tags_tag_idx on public.thought_note_tags (tag_id);

-- One row per directed pair. in_content = the [[link]] currently appears in
-- the source note's text; manual links (added from the side panel) have
-- in_content = false. relationship_type/description are optional.
create table if not exists public.thought_note_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  source_note_id uuid not null,
  target_note_id uuid not null,
  relationship_type text,
  description text not null default '',
  in_content boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint thought_note_links_pair_key unique (source_note_id, target_note_id),
  constraint thought_note_links_not_self check (source_note_id <> target_note_id),
  constraint thought_note_links_type_check check (
    relationship_type is null or relationship_type in
      ('related_to','explains','causes','contradicts','extends','questions','supports','derived_from')
  ),
  foreign key (source_note_id, user_id) references public.thought_notes(id, user_id) on delete cascade,
  foreign key (target_note_id, user_id) references public.thought_notes(id, user_id) on delete cascade
);
create index if not exists thought_note_links_target_idx on public.thought_note_links (target_note_id);

create table if not exists public.thought_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  creator text not null default '',
  source_type text not null default 'book',
  url text not null default '',
  published text not null default '',
  description text not null default '',
  cover_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint thought_sources_id_user_key unique (id, user_id),
  constraint thought_sources_title_check check (length(btrim(title)) between 1 and 500),
  constraint thought_sources_type_check check (
    source_type in ('book','paper','article','video','podcast','website','other')
  )
);
create index if not exists thought_sources_user_idx on public.thought_sources (user_id);

-- A note may cite the same source several times (several quotes).
create table if not exists public.thought_note_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  note_id uuid not null,
  source_id uuid not null,
  quote text not null default '',
  locator text not null default '',
  interpretation text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (note_id, user_id) references public.thought_notes(id, user_id) on delete cascade,
  foreign key (source_id, user_id) references public.thought_sources(id, user_id) on delete cascade
);
create index if not exists thought_note_sources_note_idx on public.thought_note_sources (note_id);
create index if not exists thought_note_sources_source_idx on public.thought_note_sources (source_id);

-- updated_at
create or replace function public.thought_touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists thought_notes_touch on public.thought_notes;
create trigger thought_notes_touch before update on public.thought_notes
  for each row when (old.title is distinct from new.title or old.content is distinct from new.content
    or old.note_type is distinct from new.note_type or old.archived is distinct from new.archived
    or old.pinned is distinct from new.pinned)
  execute function public.thought_touch_updated_at();
drop trigger if exists thought_themes_touch on public.thought_themes;
create trigger thought_themes_touch before update on public.thought_themes
  for each row execute function public.thought_touch_updated_at();
drop trigger if exists thought_note_links_touch on public.thought_note_links;
create trigger thought_note_links_touch before update on public.thought_note_links
  for each row execute function public.thought_touch_updated_at();
drop trigger if exists thought_sources_touch on public.thought_sources;
create trigger thought_sources_touch before update on public.thought_sources
  for each row execute function public.thought_touch_updated_at();
drop trigger if exists thought_note_sources_touch on public.thought_note_sources;
create trigger thought_note_sources_touch before update on public.thought_note_sources
  for each row execute function public.thought_touch_updated_at();

-- RLS: owner only, household members only, no anon.
do $$
declare
  t text;
begin
  foreach t in array array['thought_notes','thought_themes','thought_note_themes','thought_tags',
                           'thought_note_tags','thought_note_links','thought_sources','thought_note_sources']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "thought owner only" on public.%I', t);
    execute format(
      'create policy "thought owner only" on public.%I for all to authenticated '
      'using (user_id = (select auth.uid()) and public.is_household_member((select auth.uid()))) '
      'with check (user_id = (select auth.uid()) and public.is_household_member((select auth.uid())))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Private image bucket: {user_id}/... paths, owner only.
insert into storage.buckets (id, name, public)
values ('thought-images', 'thought-images', false)
on conflict (id) do nothing;

drop policy if exists "thought images owner only" on storage.objects;
create policy "thought images owner only" on storage.objects
  for all to authenticated
  using (bucket_id = 'thought-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'thought-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
