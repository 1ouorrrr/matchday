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
  // 2026-12-12 사용자 결정: 공개 무료 출처가 없는 리그(KBO 등)는 API-Sports(api-sports.io) 키 하나로 받는다. 키는 서버 환경변수 API_SPORTS_KEY에만 둔다.
  {id:'as-kbo',label:'야구 · KBO',league:'5',sport:'baseball',api:'baseball',needsKey:'API_SPORTS_KEY'},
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
// API-Sports 영문 팀 이름 → 한국어 이름(KBO 10개 구단). 모르는 이름은 영문 그대로 쓴다.
const kboTeams={'Doosan Bears':'두산 베어스','Hanwha Eagles':'한화 이글스','Kia Tigers':'KIA 타이거즈','KIA Tigers':'KIA 타이거즈','Kiwoom Heroes':'키움 히어로즈','KT Wiz':'KT 위즈','KT Wiz Suwon':'KT 위즈','kt wiz':'KT 위즈','LG Twins':'LG 트윈스','Lotte Giants':'롯데 자이언츠','NC Dinos':'NC 다이노스','Samsung Lions':'삼성 라이온즈','SSG Landers':'SSG 랜더스'};
// 올스타전 팀(KBO 드림·나눔 등)은 시즌 팀 목록에서 뺀다.
const allStarTeam=/^(dream|nanum|all[- ]?stars?|east all[- ]?stars|west all[- ]?stars)$/i;
const kboName=name=>kboTeams[name]||kboTeams[Object.keys(kboTeams).find(k=>k.toLowerCase()===String(name).toLowerCase())]||String(name).slice(0,60);
const fail=(status,message)=>Object.assign(new Error(message),{status});
const aliases={'Arsenal':'아스널','Tottenham Hotspur':'토트넘','Manchester City':'맨체스터 시티','Manchester United':'맨체스터 유나이티드','Liverpool':'리버풀','Chelsea':'첼시','Real Madrid':'레알 마드리드','Barcelona':'바르셀로나','Bayern Munich':'바이에른 뮌헨'};
const kstDate=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
// 2026-12-12 사용자 결정: 목록에 없는 대회도 API-Sports 무료 키 하나로 이름 검색해 받는다. 호스트는 아래 표에서만 고르고,
// 대회 ID는 숫자만 허용한다(사용자 입력 URL은 만들지 않는다). provider ID 형식: as:<종목>:<리그 번호>
const apiSportsKinds={football:{host:'v3.football',ko:'축구',format:'90분',homeFirst:true},baseball:{host:'v1.baseball',ko:'야구',format:'9이닝'},basketball:{host:'v1.basketball',ko:'농구',format:'4쿼터',homeFirst:true},hockey:{host:'v1.hockey',ko:'아이스하키',format:'3피리어드',homeFirst:true},volleyball:{host:'v1.volleyball',ko:'배구',format:'세트제',homeFirst:true},handball:{host:'v1.handball',ko:'핸드볼',format:'60분',homeFirst:true},rugby:{host:'v1.rugby',ko:'럭비',format:'80분',homeFirst:true}};
// 한국어로 부르는 대회 이름 → API-Sports 검색어(영문).
const searchAliases={'K리그':'K League','케이리그':'K League','K리그1':'K League 1','KBL':'KBL','한국프로농구':'KBL','V리그':'V-League','브이리그':'V-League','한국프로배구':'V-League','일본프로야구':'NPB','NPB':'NPB','J리그':'J1 League','제이리그':'J1 League','NBA':'NBA','미국프로농구':'NBA','NHL':'NHL','챔피언스리그':'Champions League','챔스':'Champions League','리그앙':'Ligue 1','에레디비시':'Eredivisie','MLS':'Major League Soccer','CPBL':'CPBL','대만프로야구':'CPBL','중국슈퍼리그':'Super League','유로파리그':'Europa League','KBO':'KBO','한국프로야구':'KBO','크보':'KBO'};
function provider(id){
  const m=/^as:([a-z]+):(\d{1,8})$/.exec(String(id));
  if(m&&apiSportsKinds[m[1]])return {id,label:`${apiSportsKinds[m[1]].ko} · 리그 ${m[2]}`,league:m[2],sport:m[1],api:m[1],needsKey:'API_SPORTS_KEY',dynamic:true};
  const p=registry.find(p=>p.id===id);if(!p)throw fail(400,'지원하지 않는 대회입니다. 목록에서 선택해 주세요.');return {...p};
}
export function providerList(){return registry.filter(p=>!p.hidden).map(p=>({...p,competition:p.label.split(' · ')[1],ready:p.needsKey?true:p.verified||p.sport!=='esports'||!!process.env.PANDASCORE_TOKEN,note:p.needsKey?(process.env[p.needsKey]?'API-Sports 공개 일정 · 정규 시즌·포스트시즌 포함':'일정 제공처 연결 대기 중'):p.id==='lp-lck'?'Leaguepedia 공개 일정 · LCK컵·정규 라운드·플레이오프 포함':p.verified?'2026 공식 참가팀 19개 · 팀별 경기 시각까지 확인 후 추가':p.sport==='esports'?'LoL · '+p.label.split(' · ')[1]+(process.env.PANDASCORE_TOKEN?' / 대회별 참가 팀을 조회합니다.':' / 자동 수집을 위한 서버 API 연결 설정이 필요합니다.'):p.sport==='baseball'?'MLB Stats API · 시범 경기, 정규 시즌 및 포스트시즌 포함':'ESPN 공개 데이터 · 제공처 변경 시 연결이 중단될 수 있음'}));}
export function createCollectors(fetchImpl=fetch,{shared=null}={}){
  const cache=new Map(),riot=createRiotCollector(fetchImpl),apiSportsUsage=new Map();
  async function get(url,panda=false,extra=null){
    if(panda&&!process.env.PANDASCORE_TOKEN)throw fail(503,'LoL 자동 수집을 사용하려면 서버의 PANDASCORE_TOKEN 설정이 필요합니다. 현재 수록된 T1 달력은 계속 이용할 수 있습니다.');
    const key=url;const old=cache.get(key);if(old&&old.until>Date.now())return old.promise;
    if(cache.size>100)cache.delete(cache.keys().next().value);
    const promise=(async()=>{
      try{
        const r=await fetchImpl(url,{headers:panda?{Authorization:`Bearer ${process.env.PANDASCORE_TOKEN}`}:{Accept:'application/json','User-Agent':'MATCHDAY/1.0 (schedule calendar)',...(extra||{})},signal:AbortSignal.timeout(20000),redirect:'error'});
        if([401,403].includes(r.status))throw fail(502,'일정 제공처에서 접근을 거절했습니다. API 토큰과 이용 가능한 요금제를 확인해 주세요.');
        if(r.status===429)throw fail(503,'일정 제공처의 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
        if(!r.ok)throw fail(502,'일정 제공처가 정상 응답하지 않았습니다. 기존 데이터는 유지됩니다.');
        if(Number(r.headers.get('content-length'))>12*1024*1024)throw fail(502,'일정 제공처의 응답이 너무 큽니다.');
        const raw=await r.text();if(raw.length>12*1024*1024)throw fail(502,'일정 제공처의 응답이 너무 큽니다.');
        return JSON.parse(raw);
      }catch(e){cache.delete(key);if(e.status)throw e;throw fail(502,'일정 제공처에 연결하지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.');}
    })();cache.set(key,{promise,until:Date.now()+(extra?60:5)*60000});return promise;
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
  // API-Sports: 무료 요금제는 하루 100회 요청이라 응답을 1시간 캐시한다. 오류는 HTTP 200 + errors 필드로 온다.
  async function apiSports(p,path,params){
    // 공용 DB 캐시를 먼저 본다(팀·리그 7일, 경기 3시간). 다른 사용자가 이미 찾은 대회면 외부 API를 부르지 않는다.
    const sharedKey=(p.api+'/'+path+'?'+new URLSearchParams(Object.entries(params).sort())).toLowerCase().replace(/\+/g,'%20'),maxAge=(path==='games'||path==='fixtures'?3:168)*3600000;
    const stored=shared&&await shared.get(sharedKey,maxAge);
    if(Array.isArray(stored))return stored;
    const key=process.env.API_SPORTS_KEY;
    if(!key)throw fail(503,`${p.label.split(' · ')[1]} 일정 제공처가 아직 연결되지 않았습니다(운영자 설정 대기 중). 연결되면 바로 이용할 수 있습니다.`);
    // 무료 요금제(종목별 하루 100회)를 넘지 않도록 서버 인스턴스마다 종목별 하루 90회에서 막는다(캐시 적중은 세지 않음).
    const url=`https://${apiSportsKinds[p.api].host}.api-sports.io/${path}?`+new URLSearchParams(params),day=kstDate(),used=apiSportsUsage.get(p.api);
    if(!cache.has(url)||cache.get(url).until<Date.now()){
      const count=used?.day===day?used.count:0;
      if(count>=90)throw fail(503,'오늘 사용할 수 있는 대회 조회 횟수를 모두 썼습니다. 내일 다시 시도해 주세요.');
      apiSportsUsage.set(p.api,{day,count:count+1});
    }
    const d=await get(url,false,{'x-apisports-key':key});
    const errors=d?.errors&&(Array.isArray(d.errors)?d.errors:Object.values(d.errors));
    if(errors?.length){
      const text=errors.join(' ');
      if(/plan|season/i.test(text))throw fail(503,params.season?`현재 API-Sports 무료 요금제로는 ${params.season}년 시즌을 조회할 수 없습니다. 2024년 이전 시즌만 조회할 수 있습니다.`:'현재 API-Sports 요금제로는 이 정보를 조회할 수 없습니다.');
      if(/limit|request/i.test(text))throw fail(503,'API-Sports 하루 요청 한도에 도달했습니다. 내일 다시 시도해 주세요.');
      throw fail(502,'API-Sports가 요청을 거절했습니다. 서버의 API 키를 확인해 주세요.');
    }
    if(!Array.isArray(d?.response))throw fail(502,'API-Sports 응답 형식이 변경됐습니다.');
    if(shared&&d.response.length)await shared.put(sharedKey,d.response);
    return d.response;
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
    if(p.needsKey){
      if(!Number.isInteger(year)||year<2020||year>2035)throw fail(400,'연도는 2020~2035 사이로 선택해 주세요.');
      const rows=await apiSports(p,'teams',{league:p.league,season:String(year)});
      if(!rows.length)throw fail(422,`${year}년 ${p.label.split(' · ')[1]} 참가 팀을 찾지 못했습니다. 다른 연도를 선택해 주세요.`);
      return rows.map(r=>r.team||r).filter(t=>Number.isInteger(t.id)&&t.name&&!allStarTeam.test(t.name)).map(t=>({id:String(t.id),name:kboName(t.name),code:kboName(t.name)})).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
    }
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
  // 목록에 없는 대회 이름을 API-Sports 각 종목에서 검색한다(검색어는 영문·숫자만, 결과는 1시간 캐시).
  async function search(query){
    const raw=String(query||'').trim().slice(0,40);
    const alias=Object.entries(searchAliases).find(([k])=>k.replace(/\s/g,'').toLowerCase()===raw.replace(/\s/g,'').toLowerCase());
    const term=(alias?alias[1]:raw).replace(/\s+/g,' ').toLowerCase();
    if(!/^[A-Za-z0-9 .\-]{3,40}$/.test(term))throw fail(422,`'${raw.slice(0,20)}'은(는) 영문 대회 이름(예: K League, NBA)이나 대표 별칭으로 찾아 주세요.`);
    if(!process.env.API_SPORTS_KEY)throw fail(503,'목록에 없는 대회 검색이 아직 연결되지 않았습니다(운영자 설정 대기 중). 위의 대회 버튼 중에서 골라 주세요.');
    const korea=/한국|K리그|KBL|V리그|KBO|크보/.test(raw),found=[];let lastError;
    await Promise.all(Object.keys(apiSportsKinds).map(async api=>{
      try{
        for(const r of await apiSports({api,label:api},'leagues',{search:term})){
          const l=r.league||r,country=r.country?.name||'';
          if(!Number.isInteger(l?.id)||!l.name)continue;
          const name=String(l.name).slice(0,60),exact=name.toLowerCase()===term.toLowerCase();
          found.push({id:`as:${api}:${l.id}`,label:`${apiSportsKinds[api].ko} · ${name}`,competition:name,sport:api,country:String(country).slice(0,40),ready:true,needsKey:'API_SPORTS_KEY',note:'API-Sports 공개 일정',score:(exact?4:0)+(korea&&/korea/i.test(country)?3:0)+(l.type==='League'?1:0)});
        }
      }catch(e){lastError=e;}
    }));
    if(!found.length&&lastError)throw lastError;
    return found.sort((a,b)=>b.score-a.score).slice(0,5).map(({score,...p})=>p);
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
    if(p.needsKey){
      if(teamId==='ALL')throw fail(400,'팀을 하나 골라 주세요.');
      url='https://www.api-sports.io/';
      const kind=apiSportsKinds[p.api],football=p.api==='football';
      if(p.dynamic){const [l]=await apiSports(p,'leagues',{id:p.league});const name=(l?.league||l)?.name;if(name)p.label=kind.ko+' · '+String(name).slice(0,60);}
      const games=await apiSports(p,football?'fixtures':'games',{league:p.league,season:String(year),team:teamId,timezone:'Asia/Seoul'});
      const seen=new Set(),score=v=>Number.isInteger(v)?v:Number.isInteger(v?.total)?v.total:null;
      for(const r of games){
        const g=football?{id:r.fixture?.id,timestamp:r.fixture?.timestamp,status:r.fixture?.status,teams:r.teams,scores:r.goals,week:r.league?.round}:r;
        if(!Number.isInteger(g?.id)||seen.has(g.id))continue;seen.add(g.id);
        const home=g.teams?.home,away=g.teams?.away;
        if(!Number.isInteger(home?.id)||!Number.isInteger(away?.id)||!Number.isFinite(g.timestamp)){skipped++;continue;}
        const pair=kind.homeFirst?[home,away]:[away,home];
        for(const t of pair)map.set(String(t.id),{id:String(t.id),name:kboName(t.name),shortName:kboName(t.name).split(' ')[0].slice(0,20),color:'#17365d'});
        const short=String(g.status?.short||''),long=String(g.status?.long||'');
        const status=/CANC|ABD|AWD|WO/.test(short)||/cancel|abandon/i.test(long)?'cancelled':/POST|INTR|SUSP/.test(short)||/postpon|interrupt|suspend/i.test(long)?'postponed':/^(FT|AET|PEN|AOT|AP)$/.test(short)||/finish/i.test(long)?'completed':'scheduled';
        const scores=kind.homeFirst?[score(g.scores?.home),score(g.scores?.away)]:[score(g.scores?.away),score(g.scores?.home)];
        if(status==='completed'&&scores.some(s=>!Number.isInteger(s)||s<0)){skipped++;continue;}
        matches.push({id:'as-'+p.api+'-'+g.id,startsAt:new Date(g.timestamp*1000).toISOString(),team1:String(pair[0].id),team2:String(pair[1].id),status,score1:status==='completed'?scores[0]:null,score2:status==='completed'?scores[1]:null,stage:String(typeof g.week==='string'&&g.week?g.week:p.label.split(' · ')[1]).slice(0,80),format:kind.format});
      }
      matches.sort((x,y)=>Date.parse(x.startsAt)-Date.parse(y.startsAt));
    }else if(p.sport==='baseball'){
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
    return {version:1,id:`auto-${providerId.replace(/:/g,'-')}-${teamId}-${year}`,title:`${year} ${p.label.split(' · ')[1]}`,subtitle:selected.name,sport:p.sport,season:String(year),isDemo:false,...(teamId==='ALL'?{}:{defaultTeam:teamId}),defaultTeamLabel:selected.code,displayColor:color,
      coverage:`${selected.name} · ${year}년 제공처 수록 ${matches.length}경기${p.sport==='baseball'?' · 시범 경기/정규 시즌/포스트시즌 포함':''}${skipped?' · 시간/대진 미확정 '+skipped+'경기 제외':''}`,verifiedAt:kstDate(),sourceName:p.needsKey?'API-Sports (api-sports.io)':p.sport==='esports'?'PandaScore API':p.sport==='baseball'?'MLB Stats API':'ESPN 공개 경기 데이터',sourceUrl:url,
      timeNote:'추가 및 새로고침 시 자동 수집합니다. 표시 시각은 한국 시간이며 미발표·시간 미확정 경기는 제외될 수 있습니다.',collectedAt:new Date().toISOString(),syncSource:{providerId,teamId,year,color},teams:[...map.values()],matches};
  }
  return {teams,collect,search};
}
