-- 2026-12-12 사용자 결정: 처음 찾은 대회의 팀·일정(API-Sports 응답)을 공용 DB에 저장해, 다른 사용자는 외부 API 대신 DB에서 받는다.
-- 쓰기는 서버만 한다. 관리자(secret) 키를 쓰지 않고, 서버 환경변수 PROVIDER_CACHE_TOKEN을 아는 호출만
-- security definer 함수로 저장할 수 있다(토큰은 SHA-256 해시로만 DB에 보관). 읽기는 공개 데이터라 누구나 가능.
begin;

create table public.provider_cache (
  key        text primary key check (key ~ '^[a-z0-9:/?=&._%-]{1,200}$'),
  payload    jsonb not null check (jsonb_typeof(payload) = 'array' and octet_length(payload::text) <= 1048576),
  fetched_at timestamptz not null default now()
);
alter table public.provider_cache enable row level security;
create policy provider_cache_read on public.provider_cache for select to anon, authenticated using (true);
revoke all on public.provider_cache from anon, authenticated;
grant select on public.provider_cache to anon, authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.cache_writer (token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'));
revoke all on private.cache_writer from public, anon, authenticated;

create function public.put_provider_cache(p_key text, p_payload jsonb, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or not exists (
    select 1 from private.cache_writer where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    perform pg_sleep(0.5); -- 토큰 추측 속도를 늦춘다
    raise exception 'cache write not allowed' using errcode = 'insufficient_privilege';
  end if;
  insert into public.provider_cache (key, payload, fetched_at) values (p_key, p_payload, now())
  on conflict (key) do update set payload = excluded.payload, fetched_at = now();
end $$;
revoke all on function public.put_provider_cache(text, jsonb, text) from public;
grant execute on function public.put_provider_cache(text, jsonb, text) to anon, authenticated;

commit;
-- 배포 후 1회(저장소에 올리지 않음): insert into private.cache_writer values ('<PROVIDER_CACHE_TOKEN의 SHA-256 16진수>');
