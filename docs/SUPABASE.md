# Supabase 전환

## 현재 상태
Supabase 프로젝트 `matchday`(ap-northeast-2)에 001·002 마이그레이션 적용 완료. 기본 공용 데이터는 넣지 않습니다(빈 달력으로 시작). 클라우드 API 검증 `scripts/verify-cloud-api.mjs` 27/27 통과(로컬·배포).
기존 SQLite 파일은 변경하거나 삭제하지 않습니다. 이미 실행 중인 이전 서버는 재시작 전까지 SQLite를 사용합니다.

## 연결 순서
1. 본인 Supabase 계정으로 로그인하고 새 프로젝트 `matchday`를 만듭니다. DB 비밀번호는 본인이 설정·보관합니다.
2. SQL Editor에서 `supabase/migrations/202612120001_matchday.sql` 전체를 한 번 실행합니다. 새 프로젝트 전용 초기 스키마입니다.
3. `.env.example`을 `.env`로 복사하고 프로젝트의 `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`를 설정합니다. legacy anon 키도 지원합니다.
4. 초기 데이터 입력(seed)은 하지 않습니다. 앱 실행에는 `SUPABASE_SECRET_KEY`가 필요 없으며, 이 키를 publishable 키 자리에 넣으면 서버가 시작을 거부합니다.
5. Authentication의 Site URL을 `http://localhost:3000`, 배포 후에는 실제 HTTPS 주소로 설정합니다. 이메일 인증을 사용하는 경우 가입 후 인증 메일 확인→로그인 흐름으로 동작합니다.
6. `npm start`로 Supabase 서버를 실행합니다. 이전 서버가 3000 포트를 사용하면 먼저 정상 종료합니다. 설정이 없으면 SQLite로 몰래 대체하지 않고 시작을 중단합니다.
7. `npm run test:supabase-live -- --allow-test-users`로 실제 계정 2개·CRUD·RLS를 검사합니다. 임시 검증 계정만 만들고 검사 후 제거합니다. 기존 사용자 계정을 삭제하지 않습니다.
8. 실제 브라우저에서 가입·로그인·일정 추가·갱신·메모 수정·삭제·팀 삭제·로그아웃과 캐시 조회를 확인합니다.

## 기존 계정 데이터 이전
기존 scrypt 비밀번호 해시와 세션은 Supabase에 복사하지 않습니다. 새 로그인 체계에서 같은 이메일로 가입·인증한 후 이전합니다.

- `LEGACY_DB_PATH`: 기존 SQLite 파일 경로. 기본 `./data/lck.sqlite`.
- `LEGACY_USER_EMAIL`: 이전할 기존 계정 이메일.
- `SUPABASE_MIGRATION_USER_ID`: Supabase Auth에서 확인한 새 계정 UUID.
- `SUPABASE_SECRET_KEY`: 일회성 이전용 키.

`npm run db:migrate-legacy`는 읽기 전용 사전 검사입니다. 두 계정의 이메일이 일치하는지 확인하고, 비밀번호를 읽거나 출력하지 않습니다.
대상이 맞으면 `npm run db:migrate-legacy -- --apply`로 개인 달력과 메모를 이전합니다. 실패 시 기존 SQLite는 그대로이며 같은 대상에 다시 실행할 수 있습니다.
이미 새 계정에 같은 ID로 저장한 메모는 이전 데이터로 덮어쓰므로 **첫 연결 직후, 새 메모를 작성하기 전에** 실행합니다.
이전 완료 후 로그인하여 내용을 확인하고 원본 SQLite는 백업으로 보관합니다.
작업이 끝나면 관리자 키와 이전용 환경변수를 런타임 환경에서 제거합니다.

## DB와 접근 제한
`datasets(owner, metadata)` → `teams`, `matches`는 대회별 관계를 갖습니다. `notes(user_id, dataset_id, match_id, note)`는 회원별 메모입니다.
회원·닉네임은 Supabase Auth의 `auth.users`와 `user_metadata.nickname`에서 관리합니다.
모든 앱 테이블에 RLS를 켭니다. 공개 기본 데이터는 읽기만 가능하며 개인 달력과 메모는 `auth.uid()`가 소유자와 일치해야 읽고 변경할 수 있습니다.
일정 가져오기는 `security invoker` RPC의 단일 트랜잭션입니다. 실패 시 전체 롤백하고, 같은 경기 ID를 갱신하면 메모가 유지됩니다.
팀 달력을 삭제하면 그 일정·메모가 FK cascade로 삭제됩니다. 팀 배지의 ⚙→×→확인으로 실행합니다.

## 인증과 기기 저장본
서버가 Supabase Auth에 사용자 확인을 요청합니다. 액세스·갱신 토큰은 HttpOnly 쿠키에 저장하며 브라우저 JavaScript나 IndexedDB에 반환하지 않습니다.
Origin 검사와 HTTPS Secure 쿠키를 함께 사용합니다. 현재 세션만 로그아웃하며 만료 토큰은 서버에서 갱신합니다.
IndexedDB의 공개 일정 사본은 유지하고 개인정보·메모·로그인 토큰은 넣지 않습니다.

## 검증
`npm run check`, `npm test`로 일반 검사 실행. PostgreSQL RLS 검사는 PGlite 패키지가 있는 경로를 `PGLITE_TEST_MODULE`로 지정하면 포함되며 없으면 명시적으로 skip됩니다.
이번 전환에서는 작업 폴더의 PGlite를 지정하여 **19개 모두 통과**했습니다. 실제 Supabase 클라우드 검증과는 구분합니다.

공식 참고: [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [API 키](https://supabase.com/docs/guides/getting-started/api-keys), [인증 세션](https://supabase.com/docs/guides/auth/server-side/advanced-guide).
