-- Run once in the new project's SQL Editor. Existing SQLite is not touched.
begin;
create table public.datasets (
  id text primary key check (id ~ '^[a-zA-Z0-9-]{1,60}$'),
  owner uuid references auth.users(id) on delete cascade,
  metadata jsonb not null check(jsonb_typeof(metadata)='object')
);
create index datasets_owner on public.datasets(owner);
create table public.teams (
  dataset_id text not null references public.datasets(id) on delete cascade,
  id text not null, name text not null, color text not null check(color ~ '^#[0-9a-fA-F]{6}$'),
  short_name text not null default '', primary key(dataset_id,id)
);
create table public.matches (
  dataset_id text not null references public.datasets(id) on delete cascade,
  id text not null, starts_at timestamptz not null, date date not null, time text not null,
  team1 text not null, team2 text not null, status text not null check(status in ('scheduled','completed','postponed','cancelled')),
  score1 integer, score2 integer, stage text not null, format text not null, venue text not null default '',
  primary key(dataset_id,id), check(team1<>team2),
  foreign key(dataset_id,team1) references public.teams(dataset_id,id),
  foreign key(dataset_id,team2) references public.teams(dataset_id,id),
  check ((status='completed' and score1 between 0 and 1000 and score2 between 0 and 1000 and score1 is not null and score2 is not null)
    or (status<>'completed' and score1 is null and score2 is null))
);
create index matches_start on public.matches(dataset_id,starts_at,id);
create table public.notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  dataset_id text not null, match_id text not null, note text not null default '' check(char_length(note)<=300),
  primary key(user_id,dataset_id,match_id),
  foreign key(dataset_id,match_id) references public.matches(dataset_id,id) on delete cascade
);
alter table public.datasets enable row level security;
alter table public.teams enable row level security;
alter table public.matches enable row level security;
alter table public.notes enable row level security;
create table public.hidden_datasets (
  user_id uuid not null references auth.users(id) on delete cascade,
  dataset_id text not null references public.datasets(id) on delete cascade,
  primary key(user_id,dataset_id)
);
alter table public.hidden_datasets enable row level security;
create policy hidden_own on public.hidden_datasets for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,insert,delete on public.hidden_datasets to authenticated;
grant all on public.hidden_datasets to service_role;

create policy datasets_read on public.datasets for select to anon,authenticated using(owner is null or owner=(select auth.uid()));
create policy datasets_insert on public.datasets for insert to authenticated with check(owner=(select auth.uid()));
create policy datasets_update on public.datasets for update to authenticated using(owner=(select auth.uid())) with check(owner=(select auth.uid()));
create policy datasets_delete on public.datasets for delete to authenticated using(owner=(select auth.uid()));
create policy teams_read on public.teams for select to anon,authenticated using(exists(select 1 from public.datasets d where d.id=dataset_id));
create policy teams_write on public.teams for all to authenticated using(exists(select 1 from public.datasets d where d.id=dataset_id and d.owner=(select auth.uid()))) with check(exists(select 1 from public.datasets d where d.id=dataset_id and d.owner=(select auth.uid())));
create policy matches_read on public.matches for select to anon,authenticated using(exists(select 1 from public.datasets d where d.id=dataset_id));
create policy matches_write on public.matches for all to authenticated using(exists(select 1 from public.datasets d where d.id=dataset_id and d.owner=(select auth.uid()))) with check(exists(select 1 from public.datasets d where d.id=dataset_id and d.owner=(select auth.uid())));
create policy notes_own on public.notes for all to authenticated
  using(user_id=(select auth.uid()) and exists(select 1 from public.matches m where m.dataset_id=notes.dataset_id and m.id=match_id))
  with check(user_id=(select auth.uid()) and exists(select 1 from public.matches m where m.dataset_id=notes.dataset_id and m.id=match_id));
grant select on public.datasets, public.teams, public.matches to anon;
grant select,insert,update,delete on public.datasets, public.teams, public.matches, public.notes to authenticated;
grant all on public.datasets, public.teams, public.matches, public.notes to service_role;
revoke all on public.notes from anon;

-- Security INVOKER: calls from the app are subject to RLS, including every child write.
-- p_owner is accepted only by the administrative migration/seed tool.
create function public.import_schedule(p_data jsonb, p_owner uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  target_owner uuid; target_id text:=p_data->>'id'; item jsonb; meta jsonb; existing_owner uuid;
begin
  if auth.role()='service_role' then target_owner:=p_owner;
  else
    target_owner:=auth.uid();
    if target_owner is null or (p_owner is not null and p_owner<>target_owner) then raise insufficient_privilege; end if;
  end if;
  if p_data->>'version' is distinct from '1' or jsonb_typeof(p_data->'teams') is distinct from 'array'
    or jsonb_typeof(p_data->'matches') is distinct from 'array' then raise exception 'Invalid schedule'; end if;
  if jsonb_array_length(p_data->'teams') not between 1 and 200 or jsonb_array_length(p_data->'matches')>10000 then raise exception 'Invalid schedule size'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(coalesce(target_owner::text,'public-seed'),0));
  select owner into existing_owner from public.datasets where id=target_id;
  if found and existing_owner is distinct from target_owner then raise insufficient_privilege; end if;
  if target_owner is not null and not exists(select 1 from public.datasets where id=target_id)
    and (select count(*) from public.datasets where owner=target_owner)>=10 then raise insufficient_privilege; end if;
  meta:=(p_data-'teams'-'matches'-'owner')||jsonb_build_object('enabled',true,'personal',target_owner is not null);
  insert into public.datasets(id,owner,metadata) values(target_id,target_owner,meta)
    on conflict(id) do update set metadata=excluded.metadata;
  for item in select value from jsonb_array_elements(p_data->'teams') loop
    insert into public.teams(dataset_id,id,name,color,short_name) values(target_id,item->>'id',item->>'name',item->>'color',coalesce(item->>'shortName',''))
      on conflict(dataset_id,id) do update set name=excluded.name,color=excluded.color,short_name=excluded.short_name;
  end loop;
  for item in select value from jsonb_array_elements(p_data->'matches') loop
    if (item->>'startsAt') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Timezone required'; end if;
    insert into public.matches(dataset_id,id,starts_at,date,time,team1,team2,status,score1,score2,stage,format,venue)
    values(target_id,item->>'id',(item->>'startsAt')::timestamptz,((item->>'startsAt')::timestamptz at time zone 'Asia/Seoul')::date,
      to_char((item->>'startsAt')::timestamptz at time zone 'Asia/Seoul','HH24:MI'),item->>'team1',item->>'team2',item->>'status',
      (item->>'score1')::integer,(item->>'score2')::integer,item->>'stage',item->>'format',coalesce(item->>'venue',''))
    on conflict(dataset_id,id) do update set starts_at=excluded.starts_at,date=excluded.date,time=excluded.time,team1=excluded.team1,team2=excluded.team2,
      status=excluded.status,score1=excluded.score1,score2=excluded.score2,stage=excluded.stage,format=excluded.format,venue=excluded.venue;
  end loop;
  delete from public.matches where dataset_id=target_id and id not in(select value->>'id' from jsonb_array_elements(p_data->'matches'));
  delete from public.teams where dataset_id=target_id and id not in(select value->>'id' from jsonb_array_elements(p_data->'teams'));
  return jsonb_build_object('id',target_id,'count',jsonb_array_length(p_data->'matches'));
end $$;
revoke all on function public.import_schedule(jsonb,uuid) from public,anon;
grant execute on function public.import_schedule(jsonb,uuid) to authenticated,service_role;

create function public.remove_calendar(p_id text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare own uuid; uid uuid:=auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  select owner into own from public.datasets where id=p_id;
  if not found then raise exception 'Calendar not found'; end if;
  if own is null then
    insert into public.hidden_datasets values(uid,p_id) on conflict do nothing;
    delete from public.notes where user_id=uid and dataset_id=p_id;
  elsif own=uid then delete from public.datasets where id=p_id;
  else raise insufficient_privilege; end if;
  return jsonb_build_object('deleted',true);
end $$;
create function public.restore_calendar(p_id text) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.datasets where id=p_id and owner is null) then raise insufficient_privilege; end if;
  delete from public.hidden_datasets where user_id=auth.uid() and dataset_id=p_id;
  return jsonb_build_object('id',p_id,'count',(select count(*) from public.matches where dataset_id=p_id),'reused',false);
end $$;
revoke all on function public.remove_calendar(text),public.restore_calendar(text) from public,anon;
grant execute on function public.remove_calendar(text),public.restore_calendar(text) to authenticated;
commit;
