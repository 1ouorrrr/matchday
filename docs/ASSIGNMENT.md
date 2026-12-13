# 과제 기준별 구현 현황

2026-12-13 기준입니다. 배포: https://matchday-nine-self.vercel.app · 저장소: https://github.com/1ouorrrr/matchday

## 필수 요건 5가지

| 요건 | MATCHDAY |
|---|---|
| 웹앱 | 브라우저에서 동작하는 반응형 월간 캘린더(390px~PC) |
| 프런트엔드 | `public/`: 달력, 경기 추가 창, 날짜 팝업·메모, 회원가입·로그인 |
| 백엔드 | `server/`·`api/`: Node.js 24 HTTP API(Vercel 서버리스, 서울 icn1), 입력 검증·오류 처리·Origin 검사·요청 횟수 제한 |
| 데이터베이스 | Supabase PostgreSQL + Auth, 모든 테이블 RLS(`supabase/migrations/`) |
| GitHub | 2026-12-12·12-13에 여러 번 푸시(커밋 137개 이상), 의미 있는 커밋 메시지 |
| 배포 | Vercel 공개 URL, 비로그인 접속 가능 |

## 평가 항목별 근거

| 평가 항목 | 근거 |
|---|---|
| 배포·동작 25점 | 배포 URL에서 가입·경기 추가·달력·메모 CRUD·팀 삭제 동작. 키는 `.env`·Vercel 환경변수에만 두고 `.gitignore`로 제외. 배포 검증 스크립트 `scripts/verify-cloud-api.mjs` |
| GitHub 15점 | 서로 다른 시점의 푸시, `feat:`/`fix:`/`docs:` 커밋 메시지, README(주제·실행 방법·배포 URL) |
| 프런트엔드 10점 | 일관된 디자인(남색·주황, 조선굴림체), 입력(경기 추가·메모)·목록(이달의 경기)·상세(날짜 팝업), 모바일 대응과 실패 이유 안내 |
| 백엔드 10점 | 화면과 서버 분리, `validateSchedule` 등 입력 검증, 401·403·404·409·413·429 오류 처리, 인증(Supabase Auth)·소유권·Origin·HttpOnly 쿠키 |
| 데이터베이스 10점 | datasets 1―N teams·matches, matches 1―N notes. 저장·조회·수정·삭제 실제 연동, RLS와 사용자 JWT, 관리자 키 미사용 |
| AI 협업 25점 | CLAUDE.md·스킬 2·서브에이전트·훅·플러그인·멀티에이전트 6가지 사용. 선택 이유·사례·성찰은 `docs/AI_LOG.md` 맨 위 요약 |
| 주제·보고 5점 | 응원 팀 일정 검색과 메모 기록의 불편을 줄이는 앱. README와 이 문서, AI_LOG |

## 주요 API
- `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout`: 가입·로그인·로그아웃.
- `GET /api/providers`, `/api/providers/teams`: 받을 수 있는 대회와 참가 팀.
- `POST /api/collect`: 일정 수집 → 형식 검사 → 개인 달력 저장(팀 최대 5개).
- `GET /api/matches`, `GET /api/all`: 달력 경기 조회(팀별·전체).
- `PATCH`/`DELETE /api/favorites/:id`: 경기별 메모 저장·수정(1회 요청)·삭제, 본인 것만.
- `DELETE /api/datasets`: 소유한 달력(팀) 삭제.

## DB 설계 (Supabase)
- `datasets`(id, owner→auth.users, metadata): 사용자별 개인 달력.
- `teams`(dataset_id, id, name, color, short_name), `matches`(dataset_id, id, starts_at, team1, team2, status, stage).
- `notes`(user_id, dataset_id, match_id, note ≤300자): 경기별 메모.
- `hidden_datasets`(user_id, dataset_id), `provider_cache`(key, payload, fetched_at): 공용 대회 캐시(쓰기는 토큰 해시를 확인하는 함수로만).

## 정확히 알려야 할 한계
- 무료 API만 써서, 국내 리그(K리그1·KBO·KBL)는 오늘부터 2주만 받고 비시즌에는 목록에서 빠집니다.
- 이메일 인증 화면은 있지만 비밀번호 찾기는 없습니다. 웹앱 자체의 완전 오프라인 실행(서비스 워커)은 없습니다.
- 사람은 화면 검토·방향 결정·계정 로그인을 했고, 코드 작성·수정과 검사는 AI가 했습니다.

## 제출 전 체크리스트
- [x] 서로 다른 시점의 푸시 3회 이상
- [x] Vercel 배포 URL 접속 가능
- [x] 저장소·Git 이력에 키·비밀번호·사용자 DB·학번 없음(`.env`는 `.gitignore`)
- [x] README에 주제·실행 방법·배포 URL
- [x] AI 기능 2가지 이상과 관련 파일(CLAUDE.md, `.claude/`)이 저장소에 있음
- [ ] 시크릿(비로그인) 창에서 처음부터 끝까지 시연 (제출 직전 본인 확인)
- [ ] 답안지의 모든 URL이 열리는지 확인, 서명 후 Hiclass 제출
