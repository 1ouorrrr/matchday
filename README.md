# MATCHDAY

> 배포: https://matchday-nine-self.vercel.app · 저장소: https://github.com/1ouorrrr/matchday · DB: Supabase PostgreSQL/Auth(RLS, 서울 리전)

응원하는 팀의 경기 일정을 매번 검색하지 않고 **내 달력 하나에 모아 보고, 경기마다 관전 메모를 남기는** 반응형 월간 캘린더 웹앱입니다.
여러 종목·팀을 응원하는 스포츠·e스포츠 팬이 대상입니다. 처음에는 빈 달력이 보이고, 로그인 후 `경기 추가`로 팀을 넣으면 그 팀 일정이 내 달력에 표시됩니다.

## 실행

Node.js 24 이상에서 프로젝트 폴더를 열어 실행합니다. 설치할 npm 패키지는 없습니다.

```sh
cp .env.example .env   # SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY 등 실제 값은 로컬에서만 입력
npm start              # http://localhost:3000 (PORT로 변경 가능)
```

Supabase 프로젝트에 `supabase/migrations/*.sql`을 순서대로 적용해야 합니다(설명: `docs/SUPABASE.md`, 배포: `docs/DEPLOYMENT.md`).
`.env`는 `.gitignore`로 제외하며 저장소에는 값이 빈 `.env.example`만 있습니다. 공개 배포 주소는 위의 Vercel 주소입니다.

## 핵심 기능

1. **경기 추가·자동 수집**: 종목 → 대회를 선택 상자로 고르고 `대회 찾기`를 누르면 참가 팀을 불러옵니다. 팀과 표시 색을 고르면 외부 일정을 받아 내 달력에 저장합니다. 팀은 한 사람당 최대 5개(표시 색 5가지)입니다.
2. **월간 달력**: 이달의 경기 목록, 곧 시작할 경기(SOON!), 팀 배지로 팀별/ALL 보기, 날짜를 누르면 그날 경기 팝업, 팀 삭제(⚙ → ×).
3. **계정과 관전 메모**: 이메일 회원가입·로그인(Supabase Auth), 경기별 메모 저장·수정·삭제(계정마다 분리, 달력 칸에 말풍선). 로그인하면 일정 사본을 브라우저(IndexedDB)에 저장해 로그아웃 후에도 읽기 전용으로 볼 수 있습니다.

화면은 390px 모바일부터 PC까지 대응합니다. 모바일 달력 칸은 경기 시간만, PC는 팀 약칭과 시간을 표시합니다.

## 자동 수집 범위 (무료 API만 사용)

| 제공처 | 대회 | 범위 |
|---|---|---|
| Leaguepedia(lol.fandom.com) Cargo API | LoL: LCK·MSI·롤드컵·First Stand·LPL·LEC·LCP | 2026년 전체(쇼매치 제외), 공용 캐시 3시간·재시도 |
| ESPN 공개 JSON | 축구 27개 대회, NBA·WNBA·NHL·NFL | 2026년 전체 |
| MLB Stats API | MLB | 2026년 전체 |
| TheSportsDB 무료 키 | K리그1·KBO 리그·KBL | 오늘부터 2주(하루 3경기 상한). 시즌인 달에만 목록에 보임 |

- 목록에는 2026년 일정을 실제로 받아 확인한 대회만 넣었습니다(12월 기준 40개, 비시즌 리그는 빠짐). 종목에 국내·해외 리그가 함께 있으면 '농구(국내)/농구(해외)'처럼 나눕니다.
- 팀 이름은 가장 짧은 약칭으로 표시합니다. LoL은 Leaguepedia 공식 약칭, ESPN·MLB는 약칭, 국내 리그는 흔히 쓰는 한글 약칭 표를 씁니다.
- 시각이 확정되지 않은 경기나 발표되지 않은 일정은 가짜 경기로 채우지 않습니다. 받지 못한 대회는 '무료 API 범위', '요청 속도 제한', '비시즌' 등 이유를 안내합니다.
- KBO 공식 사이트·네이버처럼 자동 수집을 금지한 곳은 크롤링하지 않습니다. 키 발급부터 무료 범위 결정까지의 과정은 `docs/API_KEY_JOURNEY.md`에 있습니다.
- 경기 시각은 UTC로 저장하고 한국 시간(KST)으로 표시합니다. 다시 받아도 경기 ID가 유지되어 메모가 사라지지 않습니다.

## 구조와 보안

```text
public/                    화면(HTML·CSS·JavaScript, 프레임워크 없음)
api/index.js               Vercel 서버리스 진입점(서울 icn1)
server/supabase-app.js     HTTP 라우팅, 입력 검증, Origin 검사, 요청 횟수 제한, 오류 처리
server/supabase-store.js   사용자 JWT로 Supabase 접근(RLS 적용)
server/supabase-auth.js    회원가입·로그인·HttpOnly 쿠키
server/providers.js        외부 일정 수집 → 공통 JSON 변환
supabase/migrations/       테이블·RLS 정책·제약·RPC
tests/                     데이터·권한·CRUD·수집 실패·보안 회귀 테스트
.claude/, CLAUDE.md        AI 협업 구성(스킬·서브에이전트·훅·멀티에이전트)
plugins/matchday-toolkit/  위 구성을 묶은 Claude Code 플러그인
```

- 모든 테이블에 RLS를 켜고, 일반 요청은 로그인한 사용자의 토큰과 publishable 키로 보냅니다. 관리자(secret) 키로 실행하면 서버가 시작을 거부합니다.
- 키는 `.env`와 Vercel 환경변수에만 둡니다. 공용 대회 캐시 쓰기 토큰은 DB에 해시로만 저장합니다.
- 다른 출처의 쓰기 요청은 Origin 검사로 막고, 로그인 쿠키는 HttpOnly·SameSite=Strict입니다. 입력과 외부 응답은 화면에 넣을 때 이스케이프합니다. 출처 링크는 HTTPS만 허용하고, 사용자가 입력한 URL은 서버가 가져오지 않습니다.
- 제한: 팀 5개(서버 검사, DB 상한 10), 메모 300자, 업로드 512KB.

## 검증

```sh
npm run check
npm test
```

테스트 39개(실제 DB가 없으면 건너뛰는 RLS 통합 테스트 1개 포함)로 형식 오류, 날짜·시간대, 수집기 매핑과 실패 처리, 사용자 격리, Origin 방어, 메모 CRUD, 플러그인 사본 일치를 검사합니다.
배포 사이트에서 회원가입·경기 추가·메모·팀 삭제와 390px 모바일 화면을 직접 확인했습니다.

## 과제 자료

- [AI 협업 기록 (맨 위가 제출용 요약)](docs/AI_LOG.md)
- [프로젝트 AI 규칙](CLAUDE.md)
- [API 키와 무료 범위 결정 과정](docs/API_KEY_JOURNEY.md)
- [과제 기준별 구현 현황](docs/ASSIGNMENT.md)
- [데이터 형식](docs/DATA_FORMAT.md) · [Supabase](docs/SUPABASE.md) · [배포](docs/DEPLOYMENT.md)

이 저장소에는 학생의 성명·학번·답안지를 넣지 않습니다. 기존 SQLite 데이터(`server/app.js`, `database.js`, `auth.js`)는 이전·회귀 검사용으로만 남겨 두고, 실제 실행 경로는 Supabase입니다.
