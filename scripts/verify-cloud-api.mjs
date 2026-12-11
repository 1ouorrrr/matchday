// 실제 Supabase에 연결된 MATCHDAY 서버(로컬 또는 배포 URL)를 HTTP API만으로 검증한다.
// 관리자 키를 쓰지 않는다. 임시 계정 2개를 만들고, 끝나면 정리할 이메일 목록을 출력한다.
//   node scripts/verify-cloud-api.mjs http://localhost:3100
//   node scripts/verify-cloud-api.mjs https://<배포주소>

const BASE = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const ORIGIN = new URL(BASE).origin;
const stamp = Date.now().toString(36);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

function client() {
  const jar = new Map();
  return async function call(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        'Content-Type': 'application/json', Origin: ORIGIN,
        Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(';'); const i = pair.indexOf('=');
      const k = pair.slice(0, i), v = pair.slice(i + 1);
      if (v) jar.set(k, v); else jar.delete(k);
    }
    let data = null; try { data = await res.json(); } catch {}
    return { status: res.status, data, setCookie: res.headers.getSetCookie?.() || [] };
  };
}

const A = client(), B = client(), anon = client();
const pw = `Verify-${stamp}-pw!`;
const emailA = `matchday-verify-a-${stamp}@example.com`, emailB = `matchday-verify-b-${stamp}@example.com`;
const MATCH = 't1-2026-04-01';
const T1 = { providerId: 'panda-lck', teamId: 'T1', year: 2026, color: '#fa583b' };

// 0) 비로그인: 기본 공용 일정 없음 → 빈 달력
let r = await anon('GET', '/api/auth/me');
check('비로그인 사용자 확인', r.status === 200 && r.data.user === null);
r = await anon('GET', '/api/datasets');
check('기본 일정 없음(빈 달력)', r.status === 200 && r.data.datasets.length === 0, `${r.data?.datasets?.length}개`);
r = await anon('POST', '/api/collect', T1);
check('비로그인 팀 추가 차단(401)', r.status === 401);
r = await anon('POST', '/api/auth/login', { email: emailA, password: pw }, { Origin: 'https://evil.example' });
check('다른 출처 요청 차단(403)', r.status === 403);

// 1) 가입·로그인 (이메일 인증 꺼짐 → 바로 세션 발급)
r = await A('POST', '/api/auth/register', { email: emailA, password: pw, nickname: '검증A' });
check('계정 A 가입', r.status === 200 && r.data.user?.nickname === '검증A', JSON.stringify(r.data).slice(0, 80));
const cookie = r.setCookie.join(' ');
check('세션 쿠키 HttpOnly', /HttpOnly/i.test(cookie));
check(`세션 쿠키 Secure(${ORIGIN.startsWith('https') ? 'HTTPS라 필수' : 'HTTP라 없어야 정상'})`, ORIGIN.startsWith('https') ? /Secure/i.test(cookie) : !/Secure/i.test(cookie));
r = await B('POST', '/api/auth/register', { email: emailB, password: pw, nickname: '검증B' });
check('계정 B 가입', r.status === 200 && r.data.user?.nickname === '검증B');
r = await A('GET', '/api/datasets');
check('가입 직후 A 달력 비어 있음', r.data?.datasets?.length === 0);

// 2) A가 T1 추가 → A에게만 26경기
r = await A('POST', '/api/collect', T1);
const DS = r.data?.id;
check('A T1 추가(POST /api/collect)', r.status === 201 && /^u-/.test(DS || ''), JSON.stringify(r.data).slice(0, 80));
r = await A('GET', `/api/matches?dataset=${DS}`);
check('A T1 26경기 조회', r.status === 200 && r.data.matches.length === 26, `${r.data?.matches?.length}경기`);
r = await B('GET', '/api/datasets');
check('B에게 A의 T1 달력 없음(RLS)', r.status === 200 && r.data.datasets.length === 0, `${r.data?.datasets?.length}개`);
r = await anon('GET', '/api/datasets');
check('비로그인에게도 A의 T1 비노출', r.data?.datasets?.length === 0);

// 3) 메모 CRUD (A)
r = await A('POST', `/api/favorites/${MATCH}?dataset=${DS}`);
check('A 메모 저장(POST)', r.status === 200, JSON.stringify(r.data).slice(0, 80));
r = await A('PATCH', `/api/favorites/${MATCH}?dataset=${DS}`, { note: 'A의 관전 메모' });
check('A 메모 수정(PATCH)', r.status === 200);
r = await A('GET', `/api/matches?dataset=${DS}&saved=1`);
const aSaved = r.data?.matches || [];
check('A 메모 조회(GET saved=1)', aSaved.length === 1 && aSaved[0].note === 'A의 관전 메모', `${aSaved.length}건`);
r = await B('GET', `/api/matches?dataset=${DS}&saved=1`);
check('B가 A 달력·메모 조회 불가', r.status >= 400 || r.data?.matches?.length === 0, `HTTP ${r.status}`);
r = await B('POST', `/api/favorites/${MATCH}?dataset=${DS}`);
check('B가 A 달력에 메모 쓰기 불가', r.status >= 400, `HTTP ${r.status}`);

// 4) B도 T1을 따로 추가 → 별도 달력, 메모 삭제
r = await B('POST', '/api/collect', T1);
const DSB = r.data?.id;
check('B T1 추가(A와 다른 달력)', r.status === 201 && DSB && DSB !== DS, DSB);
r = await B('GET', `/api/matches?dataset=${DSB}&saved=1`);
check('B 달력에 A 메모 없음', r.status === 200 && r.data.matches.length === 0);
await B('POST', `/api/favorites/${MATCH}?dataset=${DSB}`);
r = await B('DELETE', `/api/favorites/${MATCH}?dataset=${DSB}`);
check('B 메모 삭제(DELETE)', r.status === 200);
r = await B('GET', `/api/matches?dataset=${DSB}&saved=1`);
check('삭제 후 B 메모 0건', r.data?.matches?.length === 0);

// 5) 달력 삭제: B는 A 달력을 못 지우고, A는 자기 달력을 지움
r = await B('DELETE', `/api/datasets?dataset=${DS}`);
check('B가 A 달력 삭제 시도 → 거절', r.status >= 400, `HTTP ${r.status}`);
r = await A('DELETE', `/api/datasets?dataset=${DS}`);
check('A T1 달력 삭제', r.status === 200);
r = await A('GET', '/api/datasets');
check('삭제 후 A 빈 달력', r.data?.datasets?.length === 0);
r = await B('GET', '/api/datasets');
check('B의 T1 달력은 유지', r.data?.datasets?.some(d => d.id === DSB));
await B('DELETE', `/api/datasets?dataset=${DSB}`);

// 7) 로그아웃
r = await B('POST', '/api/auth/logout');
r = await B('GET', '/api/auth/me');
check('로그아웃 후 비로그인 상태', r.data?.user === null);
await A('POST', '/api/auth/logout');

const failed = results.filter(x => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} 통과`);
console.log(`정리할 임시 계정: ${emailA}, ${emailB}`);
process.exit(failed ? 1 : 0);
