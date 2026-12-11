// 2026-12-12 보안 점검(security-reviewer) 반영 사항 회귀 검사
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateSchedule } from '../server/schedule.js';

const base = () => ({
  version: 1, id: 'demo-hardening', title: 't', subtitle: 's', sport: 'football', season: '2026',
  coverage: 'c', verifiedAt: '2026-12-12', sourceName: 'n', sourceUrl: 'https://example.com', timeNote: 'KST',
  isDemo: true,
  teams: [{ id: 'a', name: 'A', color: '#112233' }, { id: 'b', name: 'B', color: '#445566' }],
  matches: [{ id: 'm1', team1: 'a', team2: 'b', startsAt: '2026-12-12T10:00:00+09:00', status: 'scheduled', score1: null, score2: null, stage: 'R1', format: 'Bo1' }],
});

test('null·잘못된 배열 항목은 내부 TypeError 대신 한국어 검증 문구로 거절된다', () => {
  for (const [key, bad] of [['teams', [null]], ['matches', [null]], ['sources', [null]], ['teams', [42]]]) {
    const d = base();
    d[key] = bad;
    assert.throws(() => validateSchedule(d), err => {
      assert.ok(!(err instanceof TypeError), `${key}: TypeError가 그대로 노출됨 (${err.message})`);
      assert.match(err.message, /[가-힣]/);
      return true;
    });
  }
  assert.doesNotThrow(() => validateSchedule(base()));
});

test('DB 제약 마이그레이션이 서버 검증과 같은 기준을 갖는다', async () => {
  const sql = await readFile(new URL('../supabase/migrations/202612120002_hardening.sql', import.meta.url), 'utf8');
  for (const name of ['teams_id_format', 'teams_name_len', 'matches_id_format', 'datasets_source_https', 'datasets_limit'])
    assert.ok(sql.includes(name), `${name} 제약 누락`);
  assert.ok(sql.includes("'^[a-zA-Z0-9-]{1,60}$'"), 'ID 형식이 schedule.js keyOK와 다름');
});

test('화면은 경기 ID를 이스케이프하고 출처 링크는 https만 그린다', async () => {
  const js = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.ok(!js.includes('data-match="${m.id}"'), '경기 ID가 이스케이프 없이 삽입됨');
  assert.ok(js.includes("sources.filter(s=>/^https:\\/\\//i"), '출처 링크 https 필터 없음');
});

test('Vercel 응답 헤더에 HSTS가 있다', async () => {
  const cfg = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const keys = cfg.headers.flatMap(h => h.headers.map(x => x.key));
  assert.ok(keys.includes('Strict-Transport-Security'));
});

test('Vercel 재작성 규칙이 붙인 path 쿼리를 제거한다', async () => {
  const {stripRewriteParam} = await import('../api/index.js');
  assert.equal(stripRewriteParam('/api/matches?dataset=lck-2026&path=matches'), '/api/matches?dataset=lck-2026');
  assert.equal(stripRewriteParam('/api/notes?path=notes'), '/api/notes');
  assert.equal(stripRewriteParam('/api/datasets'), '/api/datasets');
});
