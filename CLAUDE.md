# MATCHDAY 프로젝트 규칙

## 목표와 스택
T1의 2026 LCK 일정과 사용자가 추가한 팀 일정을 보여주는 반응형 월간 캘린더.
Node.js 24 내장 HTTP + Supabase PostgreSQL/Auth, HTML/CSS/JavaScript. 의존성 설치 없이 실행 가능.
`public/`는 화면, `server/supabase-app.js`는 HTTP/검증, `server/supabase-store.js`는 RLS DB 접근,
`server/providers.js`는 외부 데이터 수집만 담당한다.

## 반드시 유지할 동작
- 기본 LCK 데이터는 T1 정규 라운드 1~4의 26경기다. LCK컵, Road to MSI, 플레이오프는 포함되지 않는다.
- 다른 종목을 추가할 때 화면에 종목별 조건문을 추가하지 않고 공통 JSON 계약과 provider adapter를 사용한다.
- `id`는 재수집 때 유지한다. 같은 경기의 시간 변경으로 메모가 사라지면 안 된다.
- 경기 시각은 시간대가 있는 ISO 문자열로 입력하고 UTC 저장, KST 화면 표시한다.
- 데이터 출처, 수집 범위, 확인일, 실데이터/연습용 여부를 표시한다. 미발표 일정이나 API 실패를 가상 경기로 채우지 않는다.
- 표시 원은 `aspect-ratio: 1 / 1; border-radius: 50%`로 유지한다. 390px 모바일과 PC에서 확인한다.
- 오늘 영역은 선택한 달과 무관하게 KST 오늘을 기준으로 한다. 경기 없음은 '현재 데이터에 등록된 경기 없음'으로 표현한다.
- 입력/외부 응답을 HTML에 삽입할 때 이스케이프한다. 출처 URL은 HTTPS만 허용한다.
- Postgres RLS를 켜고 사용자 JWT로 요청한다. 일반 요청에 관리자 키를 사용하지 않는다. Origin 검증을 제거하지 않는다.
- API 키는 `.env` 또는 배포 환경변수에만 둔다. DB/`.env`/학번은 GitHub에 올리지 않는다.
- 기본 JSON은 검증 후 db:seed로 입력한다. 기존 SQLite는 읽기 전용 이전 도구로 처리하고 삭제하지 않는다.
- 자동 수집은 지원 목록에 있는 대회만 허용한다. 사용자 입력 URL을 fetch하지 않는다.

## 검사
`npm run check` → `npm test` → 브라우저에서 실제 자동 수집/모바일/메모 확인.
데이터나 수집기를 변경할 때 `.claude/skills/schedule-check/SKILL.md` 절차를 적용하고
`docs/AI_LOG.md`에 실제 결과만 기록한다.

## 제출 기록
GitHub 푸시와 배포 URL을 임의 작성하지 않는다. 로컬 커밋은 푸시가 아니다.
학생의 소감은 본인 답변을 근거로 기록한다. 화면 검토와 수정 요청은 사람이 검토한 사례로 기록하되 직접 코드를 편집했다고 쓰지 않는다.
