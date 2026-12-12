import {createRiotCollector} from './riot.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const localLck=async()=>JSON.parse(await readFile(new URL('../data/datasets/lck-2026.json',import.meta.url),'utf8'));
// Every external URL is built from this registry, never from a user-supplied URL.
const registry=[
  {id:'riot-worlds',label:'e스포츠 · 롤드컵',league:'Worlds',sport:'esports',game:'lol',verified:true},
  {id:'espn-epl',label:'축구 · EPL',league:'eng.1',sport:'football'},
  {id:'espn-laliga',label:'축구 · 라리가',league:'esp.1',sport:'football'},
  {id:'espn-bundesliga',label:'축구 · 분데스리가',league:'ger.1',sport:'football'},
  {id:'espn-seriea',label:'축구 · 세리에 A',league:'ita.1',sport:'football'},
  {id:'mlb',label:'야구 · MLB',league:'mlb',sport:'baseball'},
  {id:'lp-lck',label:'e스포츠 · LCK',league:'LCK',sport:'esports',game:'lol',verified:true},
  // 예전에 추가한 달력(저장된 T1 일정·PandaScore)의 일정 갱신용. 새로 추가하는 목록에는 보이지 않는다.
  {id:'panda-lck',label:'e스포츠 · LCK',league:'LCK',sport:'esports',game:'lol',names:['LCK'],hidden:true},
];
// 2026-12-12 사용자 결정: LCK는 키 없이 받을 수 있는 Leaguepedia(lol.fandom.com) 공개 Cargo API로 전 팀 일정을 받는다.
// 팀 이름이 시즌 중 바뀌어도(BRION→HANJIN BRION, DRX→Kiwoom DRX) 같은 팀 ID로 묶는다.
const lckTeams=[
  ['T1','T1',['T1']],['GEN','젠지',['Gen.G']],['HLE','한화생명e스포츠',['Hanwha Life Esports']],['DK','디플러스 기아',['Dplus Kia','Dplus KIA','DWG KIA']],
  ['KT','KT 롤스터',['KT Rolster','kt Rolster']],['NS','농심 레드포스',['Nongshim RedForce','NONGSHIM RED FORCE']],['DRX','키움 DRX',['Kiwoom DRX','DRX']],
  ['BFX','BNK 피어엑스',['BNK FEARX','FearX','BNK FearX']],['BRO','한진 브리온',['HANJIN BRION','BRION','OKSavingsBank BRION']],['DNS','DN 수퍼스',['DN SOOPers','DN Freecs']],
];
const lckByName=new Map(lckTeams.flatMap(([id,ko,names])=>names.map(n=>[n.toLowerCase(),{id,ko}])));
const lckStage={'Cup':'LCK컵','Rounds 1-2':'정규 라운드 1~2','Road to MSI':'Road to MSI','Rounds 3-4':'정규 라운드 3~4','Season Play-In':'플레이-인','Season Playoffs':'플레이오프'};
function lckTeam(name){
  const known=lckByName.get(String(name).toLowerCase());
  if(known)return known;
  const id=String(name).replace(/[^A-Za-z0-9]/g,'').slice(0,20);
  return id?{id,ko:String(name).slice(0,60)}:null;
}
const fail=(status,message)=>Object.assign(new Error(message),{status});
const aliases={'Arsenal':'아스널','Tottenham Hotspur':'토트넘','Manchester City':'맨체스터 시티','Manchester United':'맨체스터 유나이티드','Liverpool':'리버풀','Chelsea':'첼시','Real Madrid':'레알 마드리드','Barcelona':'바르셀로나','Bayern Munich':'바이에른 뮌헨'};
const kstDate=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
function provider(id){const p=registry.find(p=>p.id===id);if(!p)throw fail(400,'지원하지 않는 대회입니다. 목록에서 선택해 주세요.');return p;}
export function providerList(){return registry.filter(p=>!p.hidden).map(p=>({...p,competition:p.label.split(' · ')[1],ready:p.verified||p.sport!=='esports'||!!process.env.PANDASCORE_TOKEN,note:p.id==='lp-lck'?'Leaguepedia 공개 일정 · LCK컵·정규 라운드·플레이오프 포함':p.verified?'2026 공식 참가팀 19개 · 팀별 경기 시각까지 확인 후 추가':p.sport==='esports'?'LoL · '+p.label.split(' · ')[1]+(process.env.PANDASCORE_TOKEN?' / 대회별 참가 팀을 조회합니다.':' / 자동 수집을 위한 서버 API 연결 설정이 필요합니다.'):p.sport==='baseball'?'MLB Stats API · 시범 경기, 정규 시즌 및 포스트시즌 포함':'ESPN 공개 데이터 · 제공처 변경 시 연결이 중단될 수 있음'}));}
export function createCollectors(fetchImpl=fetch){
  const cache=new Map(),riot=createRiotCollector(fetchImpl);
  async function get(url,panda=false){
    if(panda&&!process.env.PANDASCORE_TOKEN)throw fail(503,'LoL 자동 수집을 사용하려면 서버의 PANDASCORE_TOKEN 설정이 필요합니다. 현재 수록된 T1 달력은 계속 이용할 수 있습니다.');
    const key=url;const old=cache.get(key);if(old&&old.until>Date.now())return old.promise;
    if(cache.size>100)cache.delete(cache.keys().next().value);
    const promise=(async()=>{
      try{
        const r=await fetchImpl(url,{headers:panda?{Authorization:`Bearer ${process.env.PANDASCORE_TOKEN}`}:{Accept:'application/json','User-Agent':'MATCHDAY/1.0 (schedule calendar)'},signal:AbortSignal.timeout(20000),redirect:'error'});
        if([401,403].includes(r.status))throw fail(502,'일정 제공처에서 접근을 거절했습니다. API 토큰과 이용 가능한 요금제를 확인해 주세요.');
        if(r.status===429)throw fail(503,'일정 제공처의 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
        if(!r.ok)throw fail(502,'일정 제공처가 정상 응답하지 않았습니다. 기존 데이터는 유지됩니다.');
        if(Number(r.headers.get('content-length'))>12*1024*1024)throw fail(502,'일정 제공처의 응답이 너무 큽니다.');
        const raw=await r.text();if(raw.length>12*1024*1024)throw fail(502,'일정 제공처의 응답이 너무 큽니다.');
        return JSON.parse(raw);
      }catch(e){cache.delete(key);if(e.status)throw e;throw fail(502,'일정 제공처에 연결하지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.');}
    })();cache.set(key,{promise,until:Date.now()+5*60000});return promise;
  }
  async function pandaMatches(p,year){
    const leagues=await get('https://api.pandascore.co/lol/leagues?'+new URLSearchParams({'search[name]':p.league,per_page:'100'}),true);
    if(!Array.isArray(leagues))throw fail(502,'LoL 대회 응답 형식이 변경됐습니다.');
    const league=leagues.find(x=>p.names.some(name=>name.toLowerCase()===x.name?.toLowerCase()));
    if(!league)throw fail(502,`제공처에서 ${p.league} 대회를 확인하지 못했습니다. 다른 대회로 대체하지 않습니다.`);
    const rows=[];
    for(let page=1;page<=6;page++){
      const query=new URLSearchParams({'filter[league_id]':String(league.id),'range[begin_at]':`${year}-01-01T00:00:00Z,${year+1}-01-01T00:00:00Z`,per_page:'100',page:String(page),sort:'begin_at'});
      const batch=await get('https://api.pandascore.co/lol/matches?'+query,true);
      if(!Array.isArray(batch))throw fail(502,'경기 응답 형식이 변경됐습니다.');rows.push(...batch);
      if(batch.length<100)return rows;
    }
    throw fail(502,'응답이 수집 한도를 넘었습니다. 불완전한 일정은 저장하지 않습니다.');
  }
  async function lckRows(year){
    if(!Number.isInteger(year)||year<2020||year>2035)throw fail(400,'연도는 2020~2035 사이로 선택해 주세요.');
    const rows=[];
    for(let offset=0;offset<1500;offset+=500){
      const q=new URLSearchParams({action:'cargoquery',format:'json',tables:'MatchSchedule',fields:'MatchId,Team1,Team2,DateTime_UTC,OverviewPage,Tab,Team1Score,Team2Score,Winner,BestOf',where:`OverviewPage LIKE "LCK/${year} Season/%"`,order_by:'DateTime_UTC',limit:'500',offset:String(offset)});
      const d=await get('https://lol.fandom.com/api.php?'+q);
      if(d?.error)throw fail(503,'Leaguepedia가 잠시 응답을 제한했습니다. 잠시 후 다시 시도해 주세요.');
      if(!Array.isArray(d?.cargoquery))throw fail(502,'Leaguepedia 일정 응답 형식이 변경됐습니다.');
      const batch=d.cargoquery.map(x=>x.title||{});rows.push(...batch);
      if(batch.length<500)return rows.filter(r=>r.MatchId&&!/showmatch/i.test(r.OverviewPage||''));
    }
    throw fail(502,'응답이 수집 한도를 넘었습니다. 불완전한 일정은 저장하지 않습니다.');
  }
  async function liveTeams(id,year){
    if(id==='lp-lck'){
      const map=new Map();
      for(const r of await lckRows(year))for(const name of [r.Team1,r.Team2]){const t=lckTeam(name);if(t&&!/^TBD$/i.test(name))map.set(t.id,{id:t.id,name:t.ko,code:t.id});}
      if(!map.size)throw fail(422,`${year}년 LCK 참가 팀을 찾지 못했습니다. 다른 연도를 선택해 주세요.`);
      const order=lckTeams.map(([id])=>id);
      return [...map.values()].sort((a,b)=>(order.indexOf(a.id)+1||99)-(order.indexOf(b.id)+1||99));
    }
    const p=provider(id);
    if(id==='panda-lck'&&!process.env.PANDASCORE_TOKEN&&year===2026){
      const d=await localLck();
      return d.teams.map(t=>({id:t.id,name:t.name,code:t.id,local:true,collectable:t.id===d.defaultTeam}));
    }
    if(p.sport==='baseball'){
      const d=await get(`https://statsapi.mlb.com/api/v1/teams?sportId=1&season=${year}`);
      if(!Array.isArray(d.teams))throw fail(502,'MLB 팀 목록 응답 형식이 변경됐습니다.');
      return d.teams.map(t=>({id:String(t.id),name:t.name,code:t.abbreviation||t.name}));
    }
    if(p.sport==='esports'){
      const rows=await pandaMatches(p,year),map=new Map();
      for(const row of rows)for(const {opponent:t} of row.opponents||[])if(t)map.set(String(t.id),{id:String(t.id),name:t.name,code:t.acronym||String(t.id)});
      return [...map.values()];
    }
    const d=await get(`https://site.api.espn.com/apis/site/v2/sports/${p.sport==='baseball'?'baseball':'soccer'}/${p.league}/teams?limit=100`);
    const rows=d.sports?.[0]?.leagues?.[0]?.teams;if(!Array.isArray(rows))throw fail(502,'팀 목록 응답 형식이 변경됐습니다.');
    return rows.map(({team:t})=>({id:String(t.id),name:aliases[t.displayName]?`${aliases[t.displayName]} (${t.displayName})`:t.displayName,code:t.abbreviation||String(t.id)}));
  }
  async function teams(id,year){
    provider(id);if(id==='riot-worlds')return riot.teams(year);
    try{return await liveTeams(id,year);}catch(error){
      try{
        const saved=JSON.parse(await readFile(new URL('../data/team-catalogs/'+id+'-'+year+'.json',import.meta.url),'utf8'));
        if(saved.provider!==id||saved.year!==year||!saved.teams?.length)throw error;
        return saved.teams.map(t=>({...t,name:aliases[t.name]?aliases[t.name]+' ('+t.name+')':t.name,cached:true,catalogCheckedAt:saved.checkedAt}));
      }catch{throw error;}
    }
  }
  async function collectLck({teamId,year,color}){
    if(!Number.isInteger(year)||year<2020||year>2035||typeof teamId!=='string'||!/^[A-Za-z0-9]{1,20}$/.test(teamId)||!/^#[0-9a-f]{6}$/i.test(color))throw fail(400,'연도·팀·색상을 확인해 주세요.');
    const rows=await lckRows(year),map=new Map(),matches=[],seen=new Set();let skipped=0,selected;
    for(const r of rows){
      const a=lckTeam(r.Team1),b=lckTeam(r.Team2);
      if(!a||!b||(a.id!==teamId&&b.id!==teamId))continue;
      selected=a.id===teamId?a:b;
      const time=r['DateTime UTC'],precision=Number(r['DateTime UTC__precision']||0);
      if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time||'')||precision>0||a.id===b.id||/^TBD$/i.test(r.Team1+r.Team2)){skipped++;continue;}
      const id='lp-'+createHash('sha1').update(r.MatchId).digest('hex').slice(0,16);
      if(seen.has(id))continue;seen.add(id);
      for(const t of [a,b])map.set(t.id,{id:t.id,name:t.ko,shortName:t.id,color:'#17365d'});
      const s1=Number(r.Team1Score),s2=Number(r.Team2Score),done=!!r.Winner&&r.Team1Score!==''&&r.Team2Score!==''&&Number.isInteger(s1)&&Number.isInteger(s2);
      const page=String(r.OverviewPage).split('/').slice(2).join('/');
      matches.push({id,startsAt:time.replace(' ','T')+'Z',team1:a.id,team2:b.id,status:done?'completed':'scheduled',score1:done?s1:null,score2:done?s2:null,stage:((lckStage[page]||page)+(r.Tab?' · '+r.Tab:'')).slice(0,80),format:'BO'+(Number(r.BestOf)||3)});
    }
    if(!selected)throw fail(400,'해당 대회에서 팀을 찾지 못했습니다.');
    if(!matches.length)throw fail(422,'선택한 연도에 시작 시각이 확정된 경기가 없습니다. 발표되지 않은 일정은 만들지 않습니다.');
    matches.sort((x,y)=>Date.parse(x.startsAt)-Date.parse(y.startsAt));
    return {version:1,id:`auto-lp-lck-${teamId}-${year}`,title:`${year} LCK`,subtitle:selected.ko,sport:'esports',season:String(year),isDemo:false,defaultTeam:teamId,defaultTeamLabel:teamId,displayColor:color,
      coverage:`${selected.ko} · ${year} LCK 전체(LCK컵·정규 라운드·플레이오프 등) ${matches.length}경기${skipped?' · 시간/대진 미확정 '+skipped+'경기 제외':''}`,verifiedAt:kstDate(),sourceName:'Leaguepedia (lol.fandom.com)',sourceUrl:`https://lol.fandom.com/wiki/LCK/${year}_Season`,
      timeNote:'추가 및 새로고침 시 자동 수집합니다. Leaguepedia의 UTC 시각을 한국 시간으로 표시하며 시간 미확정 경기는 제외합니다.',collectedAt:new Date().toISOString(),syncSource:{providerId:'lp-lck',teamId,year,color},teams:[...map.values()],matches};
  }
  async function collect({providerId,teamId,year,color}){
    if(providerId==='riot-worlds')return riot.collect({teamId,year,color});
    if(providerId==='lp-lck')return collectLck({teamId,year,color});
    const p=provider(providerId);
    if(providerId==='panda-lck'&&!process.env.PANDASCORE_TOKEN&&year===2026){
      if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))throw fail(400,'표시 색상을 확인해 주세요.');
      const d=await localLck();
      if(teamId!=='ALL'&&teamId!==d.defaultTeam)throw fail(503,'현재 저장된 일정은 T1 경기뿐입니다. 다른 팀의 전체 일정은 API 연결 후 추가할 수 있습니다.');
      const result={...d,id:'local-lck-2026-'+teamId,defaultTeamLabel:teamId,displayColor:color,subtitle:'저장된 T1 일정 · 자동 수집 아님'};if(teamId==='ALL'){delete result.defaultTeam;result.coverage='ALL · 현재 저장된 T1 관련 26경기만 표시 · LCK 전체 일정 아님';}return result;
    }
    if(!Number.isInteger(year)||year<2020||year>2035||typeof teamId!=='string'||!(teamId==='ALL'||/^\d{1,12}$/.test(teamId))||!/^#[0-9a-f]{6}$/i.test(color))throw fail(400,'연도·팀·색상을 확인해 주세요.');
    const available=await teams(providerId,year),selected=teamId==='ALL'?{id:'ALL',name:'전체 팀',code:'ALL'}:available.find(x=>x.id===teamId);
    if(!selected)throw fail(400,'해당 대회에서 팀을 찾지 못했습니다.');
    const map=new Map(),matches=[];let skipped=0;let url;
    if(p.sport==='baseball'){
      url='https://www.mlb.com/schedule';
      const d=await get('https://statsapi.mlb.com/api/v1/schedule?'+new URLSearchParams({sportId:'1',...(teamId==='ALL'?{}:{teamId}),startDate:`${year}-01-01`,endDate:`${year}-12-31`}));
      if(!Array.isArray(d.dates))throw fail(502,'MLB 경기 응답 형식이 변경됐습니다.');
      const games=d.dates.flatMap(day=>day.games||[]);
      if(d.totalGames!==games.length)throw fail(502,'MLB 경기 응답이 불완전합니다. 기존 데이터를 유지합니다.');
      const seen=new Set();
      for(const g of games){
        if(seen.has(g.gamePk))continue;seen.add(g.gamePk);
        const opponents=[g.teams?.away,g.teams?.home];
        if(opponents.some(x=>!x?.team)||(teamId!=='ALL'&&!opponents.some(x=>String(x.team.id)===teamId))||!g.gameDate||g.status?.startTimeTBD){skipped++;continue;}
        for(const {team:t} of opponents)map.set(String(t.id),{id:String(t.id),name:t.name,shortName:available.find(x=>x.id===String(t.id))?.code||t.name,color:'#17365d'});
        const description=g.status?.detailedState||'';
        const status=/cancel/i.test(description)?'cancelled':/postpon|suspend/i.test(description)?'postponed':g.status?.abstractGameState==='Final'?'completed':'scheduled';
        const scores=opponents.map(x=>x.score);
        if(status==='completed'&&scores.some(s=>!Number.isInteger(s)||s<0)){skipped++;continue;}
        matches.push({id:'mlb-'+g.gamePk,startsAt:new Date(g.gameDate).toISOString(),team1:String(opponents[0].team.id),team2:String(opponents[1].team.id),status,score1:status==='completed'?scores[0]:null,score2:status==='completed'?scores[1]:null,stage:(g.seriesDescription||'MLB').slice(0,80),format:(g.scheduledInnings||9)+'이닝',venue:(g.venue?.name||'').slice(0,120)});
      }
    }else if(p.sport==='esports'){
      const rows=await pandaMatches(p,year);url='https://www.pandascore.co/';
      for(const r of rows){
        if(teamId!=='ALL'&&!(r.opponents||[]).some(x=>String(x.opponent?.id)===teamId))continue;
        if(r.opponents?.length!==2||!r.scheduled_at&&!r.begin_at){skipped++;continue;}
        const opponents=r.opponents.map(x=>x.opponent);if(opponents.some(x=>!x)){skipped++;continue;}
        for(const t of opponents)map.set(String(t.id),{id:String(t.id),name:t.name,shortName:t.acronym||t.name,color:'#17365d'});
        const status=r.status==='finished'?'completed':r.status==='canceled'?'cancelled':r.status==='postponed'?'postponed':'scheduled';
        const scores=opponents.map(t=>r.results?.find(x=>x.team_id===t.id)?.score);
        if(status==='completed'&&scores.some(s=>!Number.isInteger(s))){skipped++;continue;}
        matches.push({id:'panda-'+r.id,startsAt:new Date(r.scheduled_at||r.begin_at).toISOString(),team1:String(opponents[0].id),team2:String(opponents[1].id),status,score1:status==='completed'?scores[0]:null,score2:status==='completed'?scores[1]:null,stage:(r.serie?.full_name||r.tournament?.name||p.league).slice(0,80),format:'BO'+(r.number_of_games||3)});
      }
    }else{
      url=`https://www.espn.com/soccer/scoreboard/_/league/${p.league}`;
      const d=await get(`https://site.api.espn.com/apis/site/v2/sports/soccer/${p.league}/scoreboard?dates=${year}&limit=1000`);
      if(!Array.isArray(d.events)||d.events.length>=1000)throw fail(502,'경기 응답이 불완전합니다. 기존 데이터를 유지합니다.');
      for(const e of d.events){
        const c=e.competitions?.[0],opponents=c?.competitors;
        if(teamId!=='ALL'&&!opponents?.some(x=>String(x.team?.id)===teamId))continue;
        if(opponents?.length!==2||c.timeValid===false||!e.date){skipped++;continue;}
        for(const x of opponents){const t=x.team;map.set(String(t.id),{id:String(t.id),name:aliases[t.displayName]||t.displayName,shortName:t.abbreviation||t.shortDisplayName||String(t.id),color:/^[0-9a-f]{6}$/i.test(t.color)?'#'+t.color:'#17365d'});}
        const type=c.status?.type||e.status?.type||{},cancel=/cancel/i.test(type.name||''),postponed=/postpon/i.test(type.name||'');
        const status=cancel?'cancelled':postponed?'postponed':type.completed?'completed':'scheduled';
        const scores=opponents.map(x=>Number(typeof x.score==='object'?x.score.value:x.score));
        if(status==='completed'&&scores.some(s=>!Number.isInteger(s)||s<0)){skipped++;continue;}
        matches.push({id:'espn-'+e.id,startsAt:new Date(e.date).toISOString(),team1:String(opponents[0].team.id),team2:String(opponents[1].team.id),status,score1:status==='completed'?scores[0]:null,score2:status==='completed'?scores[1]:null,stage:p.label,format:p.sport==='baseball'?'9이닝':'90분',venue:(c.venue?.fullName||'').slice(0,120)});
      }
    }
    if(!matches.length)throw fail(422,'선택한 연도에 시작 시각이 확정된 경기가 없습니다. 발표되지 않은 일정은 만들지 않습니다.');
    return {version:1,id:`auto-${providerId}-${teamId}-${year}`,title:`${year} ${p.label.split(' · ')[1]}`,subtitle:selected.name,sport:p.sport,season:String(year),isDemo:false,...(teamId==='ALL'?{}:{defaultTeam:teamId}),defaultTeamLabel:selected.code,displayColor:color,
      coverage:`${selected.name} · ${year}년 제공처 수록 ${matches.length}경기${p.sport==='baseball'?' · 시범 경기/정규 시즌/포스트시즌 포함':''}${skipped?' · 시간/대진 미확정 '+skipped+'경기 제외':''}`,verifiedAt:kstDate(),sourceName:p.sport==='esports'?'PandaScore API':p.sport==='baseball'?'MLB Stats API':'ESPN 공개 경기 데이터',sourceUrl:url,
      timeNote:'추가 및 새로고침 시 자동 수집합니다. 표시 시각은 한국 시간이며 미발표·시간 미확정 경기는 제외될 수 있습니다.',collectedAt:new Date().toISOString(),syncSource:{providerId,teamId,year,color},teams:[...map.values()],matches};
  }
  return {teams,collect};
}
