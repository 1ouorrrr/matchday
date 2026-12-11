import {readFile} from 'node:fs/promises';
const source='https://lolesports.com/en-GB/tournament/115660540725177488/stage/115660540725570706';
const fail=message=>Object.assign(new Error(message),{status:502});
const catalog=()=>readFile(new URL('../data/team-catalogs/riot-worlds-2026.json',import.meta.url),'utf8').then(JSON.parse);
const validTime=m=>typeof m.startTime==='string'&&/Z$/.test(m.startTime)&&Number.isFinite(Date.parse(m.startTime))&&m.startTime.startsWith('2026-');
export function parseRiotMatches(html){
  const chunks=[...html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)].map(x=>{try{return JSON.parse(x[1])[1]||'';}catch{return '';}}).join('');
  const matches=new Map(),expected=new Set();
  function walk(o){
    if(!o||typeof o!=='object')return;
    if(o.__typename==='Match'&&o.id){expected.add(o.id);if(o.matchTeams&&Object.hasOwn(o,'startTime'))matches.set(o.id,o);}
    for(const v of Object.values(o))walk(v);
  }
  for(const line of chunks.split('\n')){try{walk(JSON.parse(line.slice(line.indexOf(':')+1)));}catch{}}
  if(!matches.size||[...expected].some(id=>!matches.has(id)))throw fail('공식 경기 데이터가 불완전합니다. 기존 일정을 유지합니다.');
  return [...matches.values()];
}
export function createRiotCollector(fetchImpl=fetch){
  let pending;
  async function load(){
    if(pending)return pending;
    pending=(async()=>{
      const saved=await catalog();
      const r=await fetchImpl(source,{signal:AbortSignal.timeout(15000),redirect:'error'});
      if(!r.ok)throw fail('공식 롤드컵 일정에 연결하지 못했습니다. 기존 일정을 유지합니다.');
      const html=await r.text();if(html.length>8e6)throw fail('공식 일정 응답이 너무 큽니다.');
      const matches=parseRiotMatches(html),roster=new Map(saved.teams.map(t=>[t.id,t]));
      const seen=new Set();
      for(const m of matches){
        if(m.matchTeams.length!==2)throw fail('미확정 대진이 있습니다. 일정을 확인한 후 다시 추가해 주세요.');
        for(const t of m.matchTeams){if(!roster.has(t.teamId)||roster.get(t.teamId).code!==t.code)throw fail('공식 참가팀과 경기 대진이 일치하지 않습니다.');seen.add(t.teamId);}
      }
      if(seen.size!==roster.size)throw fail('공식 참가팀 일부의 경기 데이터가 누락되었습니다.');
      return {...saved,matches};
    })().catch(e=>{pending=null;throw e;});
    return pending;
  }
  async function teams(year){
    if(year!==2026)throw fail('이 연도의 롤드컵 참가팀은 아직 검증되지 않았습니다.');
    let d,cached=false;try{d=await load();}catch{d=await catalog();cached=true;}
    return d.teams.map(t=>{const rows=d.matches.filter(m=>m.matchTeams.some(x=>x.teamId===t.id)),missing=rows.filter(m=>!validTime(m)).length;return {...t,cached,collectable:rows.length>0&&!missing,availabilityNote:missing?`공식 일정에서 ${missing}경기의 시각이 누락되어 추가를 보류했습니다.`:'공식 참가팀과 모든 경기의 날짜·시각을 확인했습니다.'};});
  }
  async function collect({teamId,year,color}){
    if(year!==2026||!/^#[0-9a-f]{6}$/i.test(color||''))throw fail('연도와 색상을 확인해 주세요.');
    const d=await load(),selected=d.teams.find(t=>t.id===teamId);
    if(!selected)throw fail('2026 롤드컵 공식 참가팀이 아닙니다.');
    const rows=d.matches.filter(m=>m.matchTeams.some(t=>t.teamId===teamId));
    if(!rows.length||rows.some(m=>!validTime(m)))throw fail('선택한 팀의 일부 경기 시각을 확인하지 못했습니다. 불완전한 일정은 추가하지 않습니다.');
    const matches=rows.map(m=>{
      const complete=m.state==='completed',scores=m.matchTeams.map(t=>t.result?.gameWins);
      if(complete&&scores.some(s=>!Number.isInteger(s)||s<0))throw fail('공식 경기 결과가 불완전합니다.');
      return {id:'riot-'+m.id,startsAt:m.startTime,team1:m.matchTeams[0].teamId,team2:m.matchTeams[1].teamId,status:complete?'completed':'scheduled',score1:complete?scores[0]:null,score2:complete?scores[1]:null,stage:'2026 Worlds · '+m.description,format:'시리즈'};
    });
    return {version:1,id:'auto-riot-worlds-'+teamId+'-2026',title:'2026 롤드컵',subtitle:selected.name,sport:'esports',season:'2026',isDemo:false,defaultTeam:teamId,defaultTeamLabel:selected.code,displayColor:color,coverage:`${selected.code} · 공식 대진과 시각이 확인된 전체 ${matches.length}경기`,verifiedAt:new Date().toISOString().slice(0,10),sourceName:'LoL Esports 공식 대진표',sourceUrl:source,crossCheckUrl:d.sourceUrl,timeNote:'공식 startTime을 한국 시간으로 표시합니다. 시각 누락 시 부분 추가하지 않습니다.',syncSource:{providerId:'riot-worlds',teamId,year,color},teams:d.teams.map(t=>({...t,shortName:t.code,color:'#17365d'})),matches};
  }
  return {teams,collect};
}
