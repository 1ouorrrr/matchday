# 배포 준비 — Supabase 전환

현재 실행 경로는 Node.js 24 HTTP 서버 + Supabase PostgreSQL/Auth입니다. 앱 서버에 SQLite 영구 디스크가 필요하지 않습니다. 기존 SQLite는 이전 전 백업으로 보관합니다.

1. [Supabase 연결 및 이전](SUPABASE.md)을 완료합니다.
2. Node.js 24를 실행하는 호스팅에 소스를 올리고 `npm start`를 실행합니다.
3. `HOST=0.0.0.0`, `PORT`, `APP_ORIGIN=https://실제주소`, `COOKIE_SECURE=true`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`를 설정합니다.
4. 관리자 키와 기존 계정 이전용 환경변수는 런타임에 배포하지 않습니다. LCK 신규 수집이 필요하면 PANDASCORE_TOKEN을 별도로 설정합니다.
5. Supabase 인증 Site URL/허용 redirect URL에 실제 서비스 주소를 반영합니다.
6. 시크릿 창 가입·인증·로그인, 일정 추가·조회·갱신, 메모 수정·삭제, 팀 삭제, 로그아웃 후 사본 조회를 확인합니다.
7. 앱 서버 재시작 후 DB 유지와 계정 격리, 모바일을 확인하고 실제 URL과 푸시 기록을 README/답안지에 넣습니다.

현재 서버는 일반 Node HTTP 서버입니다. Supabase를 사용한다고 Vercel 배포가 자동 완성되는 것은 아닙니다. 선택한 호스팅의 실행 방식에 맞춰 배포 설정을 추가해야 합니다.

배포 주소: https://matchday-nine-self.vercel.app (GitHub https://github.com/1ouorrrr/matchday 연결, main 푸시 시 자동 배포).

## Vercel 배포 설정
사용자 요청에 따라 Vercel + Supabase로 진행합니다. `vercel.json`과 `api/index.js`를 추가했습니다. 화면은 public 정적 파일, API는 Node.js 24 Vercel Function입니다. DB는 Supabase에 저장하므로 함수 파일 시스템에 저장하지 않습니다.
GitHub를 연결하고 Root Directory를 앱 폴더로 선택합니다. 이 폴더 자체를 저장소 루트로 올리면 별도 하위 경로 설정은 필요 없습니다. Framework Preset은 Other, Node 버전은 24.x이며 설정 파일의 buildCommand/outputDirectory를 사용합니다.
Vercel 환경변수: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, APP_ORIGIN(정확한 실제 HTTPS 주소), COOKIE_SECURE=true. 선택: API_SPORTS_KEY(KBO·목록 밖 대회), PROVIDER_CACHE_TOKEN(공용 대회 캐시 쓰기, `202612120003_provider_cache.sql` 실행 후 토큰의 SHA-256을 `private.cache_writer`에 1회 insert). SUPABASE_SECRET_KEY 및 SQLite 파일은 업로드하지 않습니다. LCK 토큰은 필요한 경우에만 추가합니다.
Preview 주소와 Production 주소가 다르면 APP_ORIGIN도 환경별로 맞춥니다. 최종 채점 URL은 로그인 없이 열리도록 Vercel Deployment Protection 설정을 확인해야 합니다.
코드의 메모리 요청 제한은 함수 인스턴스 단위입니다. Supabase Auth 자체의 제한도 적용됩니다. 공개 배포 후 함수 실행 시간 안에 실제 일정 수집이 끝나는지 검증해야 합니다.
2026-12-12 배포 완료. 배포 환경에서만 `/api/:path*` 재작성이 `?path=`를 덧붙여 400이 나는 문제를 `api/index.js`에서 수정했습니다. 배포 주소로 `node scripts/verify-cloud-api.mjs https://matchday-nine-self.vercel.app` 검증.
