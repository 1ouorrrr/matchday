#!/usr/bin/env node
// Claude Code hook for MATCHDAY.
//   pre  (PreToolUse, Edit|Write): .env / SQLite 원본 / 비밀키가 든 내용의 수정을 막는다.
//   post (PostToolUse, Edit|Write): 앱 코드·데이터가 바뀌면 `npm run check`를 실행하고 결과를 기록한다.
// 종료 코드 2 = Claude에게 차단/실패 사유를 돌려줌, 0 = 통과.
import { appendFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const mode = process.argv[2];
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const logDir = path.join(root, '.claude', 'logs');
const logFile = path.join(logDir, 'hook.log');

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let input = {};
try { input = JSON.parse(raw || '{}'); } catch { process.exit(0); }

const filePath = input.tool_input?.file_path || '';
const rel = path.relative(root, path.resolve(root, filePath)).split(path.sep).join('/');
// 기록은 한국 시간(KST)으로 남긴다.
const stamp = () => new Date(Date.now() + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 19) + ' KST';
function log(line) {
  try { mkdirSync(logDir, { recursive: true }); appendFileSync(logFile, `${stamp()} ${line}\n`); } catch {}
}

if (mode === 'pre') {
  // 1) 비밀 파일·원본 DB 보호
  if (/^\.env($|\.)/.test(rel) && rel !== '.env.example') {
    log(`BLOCK edit ${rel} (env file)`);
    console.error(`[hook] ${rel}은(는) 비밀값 파일이라 AI가 수정하지 않습니다. 사람이 직접 편집하세요.`);
    process.exit(2);
  }
  if (/^data\/.*\.sqlite/.test(rel)) {
    log(`BLOCK edit ${rel} (legacy sqlite)`);
    console.error('[hook] 기존 SQLite 원본은 읽기 전용 백업입니다(CLAUDE.md 규칙). 수정하지 않습니다.');
    process.exit(2);
  }
  // 2) 코드에 실제 비밀키를 써 넣는 것 차단
  const text = [input.tool_input?.content, input.tool_input?.new_string].filter(Boolean).join('\n');
  const secret = /(sb_secret_[A-Za-z0-9_-]{10,})|(eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.)|(service_role["']?\s*[:=]\s*["'][^"']{20,})/;
  if (secret.test(text)) {
    log(`BLOCK edit ${rel} (secret-like value)`);
    console.error('[hook] 비밀키로 보이는 값이 포함되어 있습니다. 키는 .env 또는 배포 환경변수에만 둡니다.');
    process.exit(2);
  }
  process.exit(0);
}

if (mode === 'post') {
  if (!/^(public|server|api|data|scripts|supabase)\//.test(rel) && rel !== 'vercel.json') process.exit(0);
  try {
    execFileSync(process.execPath, ['scripts/check.js'], { cwd: root, stdio: 'pipe', timeout: 60000 });
    log(`CHECK ok   ${rel}`);
    process.exit(0);
  } catch (err) {
    const out = `${err.stdout || ''}${err.stderr || ''}`.trim().split('\n').slice(-15).join('\n');
    log(`CHECK FAIL ${rel}`);
    console.error(`[hook] ${rel} 수정 후 npm run check 실패:\n${out}`);
    process.exit(2);
  }
}
process.exit(0);
