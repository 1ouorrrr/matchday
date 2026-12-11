# 과제 기준별 구현 현황

2026-12-12 Supabase 전환 코드 반영 기준. 실제 클라우드 연결·이전·검증은 대기 중입니다. [전환 절차](SUPABASE.md)를 확인하세요.

이하 기존 SQLite 평가 대응 내용은 전환 전 기록입니다. 최종 답안지는 실제 Supabase 검증 후 아래 새 구조로 갱신합니다.

새 DB: Supabase PostgreSQL의 datasets, teams, matches, notes. 사용자와 닉네임: Supabase Auth. 접근 제한: 모든 앱 테이블의 RLS 및 사용자 JWT. 새 API 경로는 기존 화면과 동일합니다. 데이터/문법 검사와 PGlite PostgreSQL RLS 포함 19개 검사 통과.

기존 기록: 2026-12-12 기준. 구현 완료와 제출 완료는 다릅니다.

| 평가 항목 | 구현·근거 | 남은 작업 |
|---|---|---|
| 배포·동작 25점 | 로컬 실행, 문법·데이터 검사, 테스트 14개 통과 | 공개 HTTPS 배포, 환경변수, 영구 DB, 시크릿 창 시연 |
| GitHub 15점 | README, .gitignore, 소스·테스트 준비 | 본인 계정 확인, 저장소 생성, 서로 다른 작업 시점에 실제 푸시 3회 이상 |
| 프런트엔드 10점 | 달력, 경기 추가, 상세·메모, 가입·로그인, PC 목록과 모바일 대응 | 배포 화면 및 말풍선 마지막 위치 조정 재확인 |
| 백엔드 10점 | Node HTTP API, 검증·오류 처리, 인증·소유권·Origin 검사 | 배포에서 인증·외부 수집 재검증 |
| DB 10점 | SQLite 관계/FK, CRUD, 서버 소유권 검사 | 영구 디스크 연결, 재시작 후 데이터 유지 확인 |
| AI 협업 25점 | CLAUDE.md와 직접 만든 schedule-check 스킬을 읽고 적용, AI_LOG | 본인 성찰 검토와 증거 링크. 실제 개발 도구는 Codex이며 Claude Code 실행 기록 없음 |
| 주제·보고 5점 | 응원 팀 일정 검색을 줄이는 MATCHDAY, README·데이터 규격 | 공식 Word의 URL·푸시 기록과 본인 확인 |

## 주요 API
- POST /api/auth/register, /api/auth/login, /api/auth/logout: 가입·로그인·로그아웃.
- GET /api/providers, /api/providers/teams: 연결 대회와 참가팀 조회.
- POST /api/collect: 일정 수집→검증→개인 달력 저장.
- GET /api/matches: 달력 경기 조회.
- POST/PATCH/DELETE /api/favorites/:id: 메모 저장·수정·삭제. 관심 경기 UI는 제거했으며 경로 이름만 유지.
- POST/DELETE /api/datasets: 개인 JSON 가져오기와 소유한 달력 삭제.

## DB 설계
- datasets: id, metadata, digest, owner. 대회 정보·출처·소유권.
- teams: dataset_id, id, name, color, short_name. 대회별 팀.
- matches: dataset_id, id, starts_at, date, time, team1, team2, status. 일정·대진.
- favorites: session_id, dataset_id, match_id, note. 경기별 메모.
- sessions: id, expires. 익명 또는 계정 저장 영역.
- users: id, email, nickname, password_hash, salt, storage_id, created_at.
- auth_sessions: token_hash, user_id, expires. 로그인 인증.

SQLite에는 Supabase RLS가 없습니다. 서버 API가 계정 소유권을 검사하고 DB 파일은 웹에 공개하지 않습니다.
IndexedDB는 공개 일정의 기기 사본으로 계정 정보·토큰·메모를 제외합니다. 서버 SQLite가 원본입니다.

## 정확히 알려야 할 한계
- 기본 LCK T1 26경기는 저장된 정규 라운드 일정입니다. 신규 수집은 API 키 미설정으로 실통신 미검증입니다.
- 자동 수집은 연결 제공처만 지원합니다. 임의 대회명을 입력해 모든 사이트를 검색하는 기능은 아닙니다.
- 2026 롤드컵은 공식 참가팀 대조와 T1 6경기 수집을 확인했습니다. 시각 누락 팀은 추가를 막습니다. MSI는 미연결입니다.
- 이메일 인증·비밀번호 찾기와 웹앱 자체의 완전 오프라인 실행은 미구현입니다.
- AI 활용 2가지는 개발 과정의 CLAUDE.md와 스킬입니다. 서비스 내부 AI 기능 수가 아닙니다.
- 사람의 화면 검토·수정 요청을 기록합니다. 직접 코드를 편집하거나 Claude Code를 실행했다고 쓰지 않습니다.

## 제출 전 체크리스트
- [ ] GitHub 본인 계정 확인, 저장소 생성 및 접근 가능한 URL 확보
- [ ] 실제 푸시 3회 이상: 날짜·커밋 메시지·확인 근거 기록
- [ ] 공개 HTTPS 배포, 환경변수 및 영구 DB 설정
- [ ] 배포에서 가입→로그인→일정 추가·조회·갱신→메모 저장·수정·삭제→로그아웃 시연
- [ ] 재로그인·기기 사본 조회·삭제·다른 계정 접근 차단 확인
- [ ] 재시작 후 DB 유지, PC·모바일·시크릿 창 확인
- [ ] 저장소와 Git 이력에 키·비밀번호·사용자 DB·학번이 없는지 확인
- [ ] README 실행법·실제 배포 URL과 AI 기록·파일 링크 확인
- [ ] 공식 Word의 모든 항목과 실제 URL·푸시 기록 작성
- [ ] 사용자 본인 성찰·내용 검토 및 서명
- [ ] 제출 링크 열림 확인, 한남대 Hiclass 제출 및 완료 확인

미실행 항목은 제출 완료로 체크하지 않습니다.
