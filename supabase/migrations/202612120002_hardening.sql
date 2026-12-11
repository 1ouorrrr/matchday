-- 보안 점검(security-reviewer, 2026-12-12) 반영: 앱 서버를 거치지 않고 Supabase에 직접 요청해도
-- server/schedule.js의 검증과 같은 형식·길이·개수 제한이 DB에서 지켜지도록 한다.
-- 202612120001_matchday.sql 다음에 한 번 실행한다.
begin;

-- 1) 팀·경기 값의 형식과 길이 (validateSchedule과 같은 기준)
alter table public.teams
  add constraint teams_id_format   check (id ~ '^[a-zA-Z0-9-]{1,60}$'),
  add constraint teams_name_len    check (char_length(btrim(name)) between 1 and 60),
  add constraint teams_short_len   check (char_length(short_name) <= 30);

alter table public.matches
  add constraint matches_id_format check (id ~ '^[a-zA-Z0-9-]{1,60}$'),
  add constraint matches_time_fmt  check (time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  add constraint matches_text_len  check (char_length(stage) between 1 and 80
                                      and char_length(format) between 1 and 80
                                      and char_length(venue) <= 120);

-- 2) 데이터셋 메타데이터 크기와 출처 주소(HTTPS만)
alter table public.datasets
  add constraint datasets_meta_size check (pg_column_size(metadata) <= 65536),
  add constraint datasets_source_https check (
    coalesce(metadata->>'sourceUrl', 'https://') ~ '^https://'
    and coalesce(metadata->>'crossCheckUrl', 'https://') ~ '^https://'
  );

-- 3) 개인 달력 10개 제한을 RPC뿐 아니라 직접 insert에도 적용
create function public.enforce_dataset_limit() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  -- insert ... on conflict(일정 갱신)에서도 BEFORE INSERT가 실행되므로, 이미 있는 달력의 갱신은 제외한다.
  if new.owner is not null
     and not exists (select 1 from public.datasets where id = new.id)
     and (select count(*) from public.datasets where owner = new.owner) >= 10 then
    raise exception 'Personal calendar limit (10) reached' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function public.enforce_dataset_limit() from public, anon, authenticated;

create trigger datasets_limit before insert on public.datasets
  for each row execute function public.enforce_dataset_limit();

commit;
