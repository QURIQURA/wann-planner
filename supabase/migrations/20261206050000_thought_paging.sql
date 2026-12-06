-- Thought Library paging (wann-planner Issue #19).
-- 1) A short stored excerpt so the always-loaded note index carries no full text.
-- 2) Trigram indexes for substring search (Korean/English) on title and body.
-- 3) thought_list_notes(): one page of note ids for the list, filtered and
--    searched server-side. SECURITY INVOKER, so the existing owner-only RLS
--    on every thought_* table still applies.

alter table public.thought_notes
  add column if not exists excerpt text generated always as (left(content, 280)) stored;

create extension if not exists pg_trgm with schema extensions;

create index if not exists thought_notes_title_trgm on public.thought_notes
  using gin (title extensions.gin_trgm_ops);
create index if not exists thought_notes_content_trgm on public.thought_notes
  using gin (content extensions.gin_trgm_ops);

create or replace function public.thought_list_notes(
  p_view text default 'all',          -- 'inbox' | 'all' | 'archive'
  p_q text default null,
  p_theme_ids uuid[] default null,    -- any of these themes (caller expands subthemes)
  p_tag_id uuid default null,
  p_type text default null,           -- note_type key, or '__none'
  p_source_id uuid default null,
  p_sort text default 'updated',      -- 'updated' | 'created' | 'title'
  p_limit int default 50,
  p_offset int default 0
)
returns table (id uuid, total bigint)
language sql
stable
security invoker
set search_path = public
as $$
  with words as (
    -- escape LIKE wildcards so % and _ are searched literally
    select replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') as w
    from unnest(regexp_split_to_array(btrim(coalesce(p_q, '')), '\s+')) x
    where x <> ''
  ),
  base as (
    select n.*
    from public.thought_notes n
    where case p_view when 'archive' then n.archived else not n.archived end
      and (p_view <> 'inbox' or (n.note_type is null
           and not exists (select 1 from public.thought_note_themes t where t.note_id = n.id)))
      and (p_theme_ids is null or exists (
            select 1 from public.thought_note_themes t where t.note_id = n.id and t.theme_id = any (p_theme_ids)))
      and (p_tag_id is null or exists (
            select 1 from public.thought_note_tags t where t.note_id = n.id and t.tag_id = p_tag_id))
      and (p_type is null or (p_type = '__none' and n.note_type is null) or n.note_type = p_type)
      and (p_source_id is null or exists (
            select 1 from public.thought_note_sources s where s.note_id = n.id and s.source_id = p_source_id))
      and not exists (
            select 1 from words
            where not (
              n.title ilike '%' || w || '%'
              or n.content ilike '%' || w || '%'
              or exists (select 1 from public.thought_note_sources s
                         where s.note_id = n.id
                           and (s.quote ilike '%' || w || '%' or s.interpretation ilike '%' || w || '%'))
            ))
  )
  select b.id, count(*) over () as total
  from base b
  order by
    case when p_sort = 'title' then lower(coalesce(nullif(btrim(b.title), ''), b.excerpt)) end asc,
    case when p_sort = 'created' then b.created_at end desc,
    b.updated_at desc
  limit least(greatest(p_limit, 1), 200)
  offset greatest(p_offset, 0)
$$;

revoke all on function public.thought_list_notes(text, text, uuid[], uuid, text, uuid, text, int, int) from public, anon;
grant execute on function public.thought_list_notes(text, text, uuid[], uuid, text, uuid, text, int, int) to authenticated;
