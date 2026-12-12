# matchday-toolkit (Claude Code 플러그인)

MATCHDAY 개발에 쓰는 AI 도구를 한 패키지로 묶었다. 원본은 저장소의 `.claude/`이고, 이 폴더는 배포용 사본이다
(`tests/plugin.test.js`가 두 곳의 내용이 같은지 검사한다).

| 구성 | 파일 | 하는 일 |
|---|---|---|
| 스킬 | `skills/schedule-check/SKILL.md` | 경기 JSON·수집기 변경 시 출처·시간대·중복·권한 점검 |
| 스킬 | `skills/dev-log/SKILL.md` | 기능 단위 개발 기록(요청→결과→문제→판단→수정→근거) |
| 서브에이전트 | `agents/security-reviewer.md` | 푸시·배포 전 읽기 전용 보안 검토 |
| 훅 | `hooks/hooks.json` + `hooks/guard-and-check.mjs` | 수정 전 `.env`·SQLite 원본·비밀키 차단, 수정 후 `npm run check` |

## 설치
저장소 루트에서 Claude Code를 열고:

```
/plugin marketplace add ./
/plugin install matchday-toolkit@matchday
```

저장소 안에서 개발할 때는 `.claude/`가 이미 같은 구성을 불러오므로 설치하지 않아도 된다.
두 곳을 모두 켜면 훅이 두 번 실행되므로, 플러그인은 다른 작업 폴더나 다른 사람에게 배포할 때 쓴다.
