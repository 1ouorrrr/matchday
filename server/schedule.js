export const datasetDir = new URL('../data/datasets/', import.meta.url);
export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
const keyOK = v => typeof v==='string' && /^[a-zA-Z0-9-]{1,60}$/.test(v);
// 배열 항목이 null·숫자 등이면 속성 접근 전에 막아 내부 TypeError 문구가 응답에 실리지 않게 한다.
const isObj = v => v!==null && typeof v==='object' && !Array.isArray(v);
export function validateSchedule(d) {
  if (!d || d.version!==1 || !keyOK(d.id) || !Array.isArray(d.teams) || !Array.isArray(d.matches) || !d.teams.length || d.teams.length>200 || d.matches.length>10000) throw new Error('데이터셋 기본 형식이 올바르지 않습니다.');
  for (const k of ['title','subtitle','sport','season','coverage','verifiedAt','sourceName','sourceUrl','timeNote']) if(typeof d[k]!=='string' || !d[k].trim() || d[k].length>500)throw new Error(`필수 정보 오류: ${k}`);
  if (typeof d.isDemo!=='boolean' || !validDate(d.verifiedAt))throw new Error('isDemo 및 확인 날짜를 입력하세요.');
  if(d.displayColor!==undefined && !/^#[0-9a-f]{6}$/i.test(d.displayColor))throw new Error('표시 색상은 #RRGGBB 형식이어야 합니다.');
  for(const k of ['sourceUrl','crossCheckUrl']) if(d[k]) {let u;try{u=new URL(d[k]);}catch{throw new Error('출처 URL 오류');}if(u.protocol!=='https:' || u.username || u.password)throw new Error('출처는 HTTPS 주소여야 합니다.');}
  const ids=new Set();
  for(const t of d.teams) {
    if(!isObj(t) || !keyOK(t.id) || ids.has(t.id) || typeof t.name!=='string' || !t.name.trim() || t.name.length>60 || !/^#[0-9a-f]{6}$/i.test(t.color))throw new Error('팀 정보 오류');
    ids.add(t.id);
    if(t.shortName!==undefined&&(typeof t.shortName!=='string'||t.shortName.length>30))throw new Error('팀 약칭 오류');
  }
  const mids=new Set();
  if(d.defaultTeam!==undefined && !ids.has(d.defaultTeam))throw new Error('defaultTeam이 팀 목록에 없습니다.');
  if(d.sources!==undefined){
    if(!Array.isArray(d.sources)||d.sources.length>20)throw new Error('출처 목록 오류');
    for(const s of d.sources){if(!isObj(s))throw new Error('출처 목록 오류');let u;try{u=new URL(s.url);}catch{throw new Error('출처 URL 오류');}if(u.protocol!=='https:'||u.username||u.password||typeof s.name!=='string'||s.name.length>120)throw new Error('출처 목록 오류');}
  }
  for(const m of d.matches) {
    if(!isObj(m) || !keyOK(m.id) || mids.has(m.id) || !ids.has(m.team1) || !ids.has(m.team2) || m.team1===m.team2)throw new Error('경기 ID 또는 팀 정보 오류');
    if(typeof m.startsAt!=='string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(m.startsAt) || !validDate(m.startsAt.slice(0,10)) || !Number.isFinite(Date.parse(m.startsAt)))throw new Error('startsAt에 시간대가 포함된 유효한 날짜를 입력하세요.');
    if(!['scheduled','completed','postponed','cancelled'].includes(m.status))throw new Error('경기 상태 오류');
    if(m.status==='completed' ? ![m.score1,m.score2].every(x=>Number.isInteger(x)&&x>=0&&x<=1000) : !(m.score1===null && m.score2===null))throw new Error('완료 경기는 점수, 그 외에는 null을 입력하세요.');
    for(const k of ['stage','format'])if(typeof m[k]!=='string' || !m[k].trim() || m[k].length>80)throw new Error(`경기 ${k} 오류`);
    if(m.venue!==undefined && (typeof m.venue!=='string'||m.venue.length>120))throw new Error('경기장 정보 오류');
    mids.add(m.id);
  }
  return d;
}
