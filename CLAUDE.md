# MATCHDAY 프로젝트 규칙

## 목표와 스택
T1의 2026 LCK 일정과 사용자가 추가한 팀 일정을 보여주는 반응형 월간 캘린더.
Node.js 24 내장 HTTP + Supabase PostgreSQL/Auth, HTML/CSS/JavaScript. 의존성 설치 없이 실행 가능.
`public/`는 화면, `server/supabase-app.js`는 HTTP/검증, `server/supabase-store.js`는 RLS DB 접근,
`server/providers.js`는 외부 데이터 수집만 담당한다.

## 반드시 유지할 동작
- 기본 화면은 빈 달력이다. 공용(기본) 일정은 DB에 넣지 않으며, 팀 일정은 로그인한 사용자가 `경기 추가`로 넣은 개인 달력만 보인다(2026-12-12 사용자 결정).
- `경기 추가 → LCK`는 Leaguepedia(lol.fandom.com) 공개 Cargo API(키 불필요)로 그 해 LCK 전 팀과 전체 경기(LCK컵·정규 라운드·플레이오프, 쇼매치 제외)를 받는다(provider `lp-lck`, 2026-12-12 사용자 결정). 시즌 중 바뀐 팀 이름은 같은 팀 ID로 묶고, 경기 ID는 Leaguepedia MatchId의 해시로 재수집 때 유지한다.
- `data/datasets/lck-2026.json`(T1 정규 라운드 1~4, 26경기)과 `panda-lck`는 예전에 추가한 T1 달력의 일정 갱신용으로만 남긴다(새 추가 목록에는 보이지 않음).
- 경기 추가 창: 입력이나 대회 버튼(예시 배지) 클릭만으로는 대회를 찾지 않는다(버튼은 이름만 채움). `대회 찾기` 버튼(또는 Enter)을 눌렀을 때만 정확한 이름·별칭이나 가장 비슷한 대회를 찾아 정식 이름을 입력칸에 넣고, 반드시 '이 대회가 맞습니까?'를 물어 `맞아요`일 때만 팀을 받는다(다른 종목이면 종목도 바꿈). `아니요`면 받지 않고 입력을 되돌린다. 연결하지 않은 대회(KBO·한국프로야구·K리그 등)는 비슷한 대회로 추측하지 않고, 이름에 든 나라가 다르면(예: 한국 vs 미국) 맞추지 않는다. 대회를 찾기 전에 팀 선택을 누르면 대회를 먼저 찾으라고 안내한다(2026-12-12 사용자 결정).
- `이 기기 저장본 삭제` 버튼은 로그아웃 상태에서 기기 저장본이 있을 때만 보이고, 로그인 중에는 숨긴다(2026-12-12 사용자 결정).
- 다른 종목을 추가할 때 화면에 종목별 조건문을 추가하지 않고 공통 JSON 계약과 provider adapter를 사용한다.
- `id`는 재수집 때 유지한다. 같은 경기의 시간 변경으로 메모가 사라지면 안 된다.
- 경기 시각은 시간대가 있는 ISO 문자열로 입력하고 UTC 저장, KST 화면 표시한다.
- 데이터 출처, 수집 범위, 확인일, 실데이터/연습용 여부를 표시한다. 미발표 일정이나 API 실패를 가상 경기로 채우지 않는다.
- 표시 원은 `aspect-ratio: 1 / 1; border-radius: 50%`로 유지한다. 390px 모바일과 PC에서 확인한다.
- 세로로 쌓이는 화면(≤900px)은 위에서부터 [월 글자·날짜 | 문구] → 곧 시작하는 경기 → 미니 달력 → 이달 경기 목록 순서다. 모바일(≤740px)에서는 미니 달력을 표시하지 않고, `이달의 경기수`는 월간 목록 제목('이달의 경기 일정', 2026-12-12 사용자 결정) 줄 오른쪽 끝에 제목보다 작게 둔다(2026-12-12 사용자 결정). 윗줄 왼쪽 열은 큰 월 글자 묶음과 그 아래 날짜·시간 줄, 오른쪽 열은 오늘의 문구만 두고, 두 열의 폭은 4.2 : 5.8이고 두 열 사이 여백은 clamp(22px,6.5vw,56px)다(큰 월 글자 크기를 왼쪽 열 폭에 맞춤, 2026-12-12 사용자 결정). 미니 달력은 그 아래 전체 폭에 두되(요일·날짜는 칸 가운데라 Mo·Su 바깥에 반 칸 여백이 생김), 머리글은 월 숫자 왼쪽 끝을 Mo 글자 왼쪽 선에, THIS MONTH 오른쪽 끝을 Su 글자 오른쪽 선에 둔다(2026-12-12 사용자 결정). 문구는 닉네임 / 첫 문장 / 둘째 문장 3줄 고정이다(들여쓰기 없음, 문장 안에서 줄바꿈하지 않음, 닉네임·첫째·둘째 줄의 글씨 크기와 자간(-0.04em)은 반드시 모두 같게 하고 줄마다 따로 키우거나 벌리지 않음, 2026-12-12 사용자 최종 결정, 줄 간격 1.35). 가장 긴 줄이 오른쪽 칸 폭에 꼭 맞게 글씨 크기를 계산해 4번째 줄로 넘어가지 않게 하고, 왼쪽 묶음(월 글자 윗선~날짜·시간 줄 아랫선) 높이에서 남는 공간의 45%만 줄 간격으로 넓히고 나머지는 위아래 같은 여백으로 둔다(세로 가운데). 곧 시작하는 경기 줄 위에는 '곧 시작할 경기' 제목과 T1 배지·큰 달력 위 '이달의 캘린더' 제목을 '이달의 경기 일정' 제목과 같은 글씨 크기·굵기·자간으로 두고, 세 제목 아래에는 약간의 여백을 둔다. 곧 시작할 경기 제목 줄 오른쪽 끝에는 '현재 시간 기준으로 경기가 변경됩니다'를 작게 둔다(2026-12-12 사용자 결정), 경기 줄은 가운데 정렬, 자간으로 내용 폭의 85%까지 채우고 표시는 `SOON!`이며, 위아래 여백은 다른 블록 간격보다 좁게(특히 아래) 둔다. 모바일은 조선체가 얇아 얇은 외곽선으로 굵기를 더한다. PC 미니 달력 머리글은 THIS MONTH 왼쪽=Mo, 월 숫자 오른쪽=Su 글자선에 맞춘다. 어떤 화면에서도 `이달의 경기수` 오른쪽 끝은 Su 글자 오른쪽 선과 맞춘다. 경기 수가 0이면 `이달의 경기수`를 표시하지 않는다. 세로 배치의 이달 경기 목록은 줄 단위 높이(최대 3줄, 넘으면 스크롤, 마지막 줄을 흐리게 가리지 않음)로 두어 목록~T1 배지 줄 여백이 경기 수와 관계없이 같다(2026-12-12 사용자 결정).
- PC(≥1200px)에서 가운데 경기 블록은 큰 월 글자 윗선과 오늘의 문구 마지막 줄 아랫선에 위아래를 맞춘다.
- 오늘 영역의 날짜·시간 줄은 라벨 없이 분까지(초 없음, 2026-12-12 사용자 결정) 조선체(ChosunGuFull)로 표시하고, 가로 길이를 위의 월 글자 묶음(DEC~2026)과 같게 맞춘다.
- 날짜 팝업은 이미 받은 경기 목록으로 바로 연다(경기별 재요청 금지).
- 하루에 경기가 여러 개인 달력 칸은 3개까지 미리 보이게 칸 높이를 3등분하고(낮으면 팀·시간 한 줄), 4개부터는 칸 안에서 스크롤한다. 모바일(≤740px)은 각 경기 칸을 그 2.5배 높이로 두고 스크롤한다(2026-12-12 사용자 결정).
- 메모 말풍선은 달력 칸에서만 띄우고, 같은 날 다른 경기를 가리지 않도록 날짜 칸 오른쪽 45%와 겹치게 둔다(칸 밖으로 완전히 빼지 않음, 2026-12-12 사용자 결정). 월간 목록에는 붙이지 않는다. 모바일(터치)은 말풍선 없이 탭하면 바로 날짜 팝업을 연다(2026-12-12 사용자 결정).
- Vercel 함수 실행 지역은 Supabase와 같은 서울(`icn1`)로 둔다. 미국(iad1)으로 돌아가면 요청마다 수 초씩 느려진다.
- 오늘 영역은 선택한 달과 무관하게 KST 오늘을 기준으로 한다. 경기 없음은 '현재 데이터에 등록된 경기 없음'으로 표현한다.
- 입력/외부 응답을 HTML에 삽입할 때 이스케이프한다. 출처 URL은 HTTPS만 허용한다.
- Postgres RLS를 켜고 사용자 JWT로 요청한다. 일반 요청에 관리자 키를 사용하지 않는다. Origin 검증을 제거하지 않는다.
- API 키는 `.env` 또는 배포 환경변수에만 둔다. DB/`.env`/학번은 GitHub에 올리지 않는다.
- 시드(db:seed)는 두지 않는다. 기존 SQLite는 읽기 전용 이전 도구로 처리하고 삭제하지 않는다.
- 자동 수집은 지원 목록에 있는 대회와, 목록에 없을 때 API-Sports(api-sports.io) 무료 키(`API_SPORTS_KEY`, 서버 환경변수에만)로 검색해 사용자가 `맞아요`로 확인한 대회만 허용한다(2026-12-12 사용자 결정). 호스트는 `apiSportsKinds` 표에서만 고르고 대회 ID는 숫자만 받는다. 사용자 입력 URL을 fetch하지 않는다. 자동 수집을 금지한 사이트(KBO 공식 홈페이지 robots.txt 등)는 크롤링하지 않는다. 외부 대회 검색·API-Sports 팀 조회는 로그인한 사용자만 쓴다(무료 하루 100회 한도 보호, 응답 1시간 캐시). 처음 찾은 대회의 API-Sports 응답은 공용 테이블 `provider_cache`에 저장해 다른 사용자는 DB에서 받는다(팀·리그 7일, 경기 3시간). 쓰기는 서버만, 관리자 키 없이 `PROVIDER_CACHE_TOKEN` 해시를 확인하는 `put_provider_cache` 함수로 한다(2026-12-12 사용자 결정).

## 검사
`npm run check` → `npm test` → 브라우저에서 실제 자동 수집/모바일/메모 확인.
데이터나 수집기를 변경할 때 `.claude/skills/schedule-check/SKILL.md` 절차를 적용하고
`docs/AI_LOG.md`에 실제 결과만 기록한다.

## Claude Code 구성 (2026-12-12부터)
| 구분 | 파일 | 언제 쓰나 |
|---|---|---|
| 스킬 | `.claude/skills/schedule-check/SKILL.md` | 경기 데이터·수집기를 바꿀 때 출처·시간대·중복·권한 점검 |
| 스킬 | `.claude/skills/dev-log/SKILL.md` | 기능 하나가 끝날 때마다 기록(요청→결과→문제→판단→수정→근거) |
| 서브에이전트 | `.claude/agents/security-reviewer.md` | 푸시·배포 직전, server/·supabase/·api/ 변경 후. Read/Grep/Glob만 허용 |
| 훅 | `.claude/settings.json` + `.claude/hooks/guard-and-check.mjs` | 수정 전: .env·SQLite 원본·비밀키 입력 차단 / 수정 후: 앱 코드면 `npm run check` 자동 실행. 기록은 `.claude/logs/hook.log` |
| 멀티에이전트 | `.claude/agents/ui-designer.md`, `server-dev.md`, `qa-tester.md` | 기능 하나를 화면·서버·테스트 담당이 파일 범위를 나눠 진행. 화면·서버는 합의한 API 계약으로 병렬, 테스트는 둘이 끝난 뒤 검증 |
| 플러그인 | `plugins/matchday-toolkit/` + `.claude-plugin/marketplace.json` | 위 스킬·에이전트·훅을 한 패키지로 배포. `/plugin marketplace add ./` → `/plugin install matchday-toolkit@matchday`. `.claude/`가 원본이며 `tests/plugin.test.js`가 사본 일치를 검사 |

## 기록 규칙
- 기능 단위 작업이 끝날 때마다 `dev-log` 스킬로 `docs/AI_LOG.md`에 요청·결과·문제·판단·수정·근거를 남기고 아래 표를 갱신한다.
- 2026-12-11~12 오전 개발은 Codex로 했다. Claude Code 사용 기록은 2026-12-12 이후 항목에만 쓴다.
- 사람이 한 판단(화면 검토, 방향 결정, 계정 로그인)과 AI가 한 일(코드 작성·수정, 검사 실행)을 구분해 쓴다.

## 기능별 개발 기록
| 기능 | 상태 | 핵심 파일 | 기록 |
|---|---|---|---|
| 월간 달력·팀별 보기·오늘 경기 | 완료 | `public/app.js`, `public/styles.css` | AI_LOG 2026-12-11 |
| 반응형(PC 월간 목록, 모바일 원형 유지) | 완료 | `public/styles.css` | AI_LOG 2026-12-11~12 |
| 경기 추가·자동 수집(ESPN·MLB·롤드컵·LCK) | 완료, LCK는 Leaguepedia 실데이터로 검증 | `server/providers.js`, `server/riot.js`, `server/schedule.js` | AI_LOG 2026-12-11~12 |
| 날짜별 통합 팝업·경기별 메모 CRUD·말풍선 | 완료 | `public/app.js`, `server/supabase-store.js` | AI_LOG 2026-12-11~12 |
| 팀 삭제(개인 달력 삭제) | 완료 | `server/supabase-store.js`, migration SQL | AI_LOG 2026-12-12 |
| 회원가입·로그인(Supabase Auth) | 완료, 클라우드·배포 검증 | `server/supabase-auth.js`, `public/account*.{html,js}` | AI_LOG 2026-12-12 |
| 기기 일정 사본(IndexedDB) | 완료 | `public/cache.js` | AI_LOG 2026-12-11 |
| Supabase DB·RLS | 완료, 클라우드 검증 27/27 | `supabase/migrations/*.sql`, `scripts/verify-cloud-api.mjs` | AI_LOG 2026-12-12 |
| 빈 기본 달력·T1은 추가 시에만·모바일 표지 비율 | 완료 | `server/supabase-store.js`, `public/app.js`, `public/styles.css` | AI_LOG 2026-12-12 (Claude Code) |
| 오늘 경기 SOON·월간 목록(모바일 포함)·응원 문구·계정별 기기 저장본 | 완료(Codex 개발, Claude Code 검토·배포) | `public/app.js`, `public/cache.js`, `public/styles.css` | AI_LOG 2026-12-12 |
| Claude Code 훅·서브에이전트·dev-log 스킬 | 완료 | `.claude/` | AI_LOG 2026-12-12 (Claude Code) |
| 플러그인 패키지(matchday-toolkit) | 완료, validate·임시 설치 확인 | `plugins/matchday-toolkit/`, `.claude-plugin/marketplace.json` | AI_LOG 2026-12-12 (Claude Code) |
| 멀티에이전트로 메모 저장 1회 요청화 | 진행 | `public/app.js`, `server/supabase-store.js`, `tests/` | AI_LOG 2026-12-12 (Claude Code) |
| GitHub 저장소·푸시 | 진행(https://github.com/1ouorrrr/matchday) | — | AI_LOG 2026-12-12 (Claude Code) |
| Vercel 배포 | 완료(https://matchday-nine-self.vercel.app) | `vercel.json`, `api/index.js` | AI_LOG 2026-12-12 (Claude Code) |

## 제출 기록
GitHub 푸시와 배포 URL을 임의 작성하지 않는다. 로컬 커밋은 푸시가 아니다.
학생의 소감은 본인 답변을 근거로 기록한다. 화면 검토와 수정 요청은 사람이 검토한 사례로 기록하되 직접 코드를 편집했다고 쓰지 않는다.
