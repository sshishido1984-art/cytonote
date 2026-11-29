-- Run once in the Supabase SQL editor. No service key is used by the website.
begin;
create table public.cytonote_records (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null,
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(state) = 'object' and state->>'schema' = '1'),
  check (octet_length(state::text) <= 2000000)
);
alter table public.cytonote_records enable row level security;
revoke all on public.cytonote_records from anon, authenticated;
grant select on public.cytonote_records to authenticated;
create policy own_records on public.cytonote_records for select to authenticated
  using ((select auth.uid()) = user_id);

-- Serializes updates per user and rejects stale versions, including first-write races.
create function public.cytonote_save(p_state jsonb, p_version bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); current_version bigint;
begin
  if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object'
    or (p_state->>'schema') is distinct from '1'
    or jsonb_typeof(p_state->'attempts') is distinct from 'array'
    or jsonb_typeof(p_state->'bookmarks') is distinct from 'array'
    or jsonb_typeof(p_state->'notes') is distinct from 'object'
    or octet_length(p_state::text) > 2000000 then
    raise exception 'Invalid study record' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));
  select version into current_version from public.cytonote_records where user_id = uid;
  current_version := coalesce(current_version, 0);
  if p_version is distinct from current_version then
    raise exception 'CYTONOTE_CONFLICT' using errcode='P0001';
  end if;
  insert into public.cytonote_records(user_id,state,version,updated_at)
    values(uid,p_state,current_version+1,now())
  on conflict(user_id) do update set state=excluded.state,version=excluded.version,updated_at=excluded.updated_at;
  return current_version+1;
end;
$$;
revoke all on function public.cytonote_save(jsonb,bigint) from public, anon;
grant execute on function public.cytonote_save(jsonb,bigint) to authenticated;
commit;
