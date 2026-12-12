import {createRiotCollector} from './riot.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const localLck=async()=>JSON.parse(await readFile(new URL('../data/datasets/lck-2026.json',import.meta.url),'utf8'));
// Every external URL is built from this registry, never from a user-supplied URL.
const registry=[
  // 2026-12-12 사용자 결정: 경기 추가는 검색 대신 2026년 기준으로 실제 받아올 수 있는 대회만 선택 상자로 고른다.
  // LoL(LCK·MSI·롤드컵 우선)은 모두 Leaguepedia 공개 Cargo API(키 불필요)로 받는다. lp: 대회 페이지 패턴({y}=연도), wiki: 출처 문서.
  {id:'lp-lck',label:'e스포츠 · LCK',league:'LCK',sport:'esports',game:'lol',verified:true,lp:'LCK/{y} Season/%',wiki:'LCK/{y}_Season',scopeText:'LCK컵·정규 라운드·플레이오프'},
  {id:'lp-msi',label:'e스포츠 · MSI',league:'MSI',sport:'esports',game:'lol',verified:true,lp:'{y} Mid-Season Invitational%',wiki:'{y}_Mid-Season_Invitational',scopeText:'플레이-인·브래킷'},
  {id:'lp-worlds',label:'e스포츠 · 롤드컵',league:'Worlds',sport:'esports',game:'lol',verified:true,lp:'{y} Season World Championship%',wiki:'{y}_Season_World_Championship',scopeText:'플레이-인·본선(스위스·녹아웃)'},
  {id:'lp-fst',label:'e스포츠 · First Stand',league:'First Stand',sport:'esports',game:'lol',verified:true,lp:'{y} First Stand%',wiki:'{y}_First_Stand',scopeText:'그룹·녹아웃'},
  {id:'lp-lpl',label:'e스포츠 · LPL',league:'LPL',sport:'esports',game:'lol',verified:true,lp:'LPL/{y} Season/%',wiki:'LPL/{y}_Season',scopeText:'스플릿·플레이오프'},
  {id:'lp-lec',label:'e스포츠 · LEC',league:'LEC',sport:'esports',game:'lol',verified:true,lp:'LEC/{y} Season/%',wiki:'LEC/{y}_Season',scopeText:'스플릿·플레이오프'},
  {id:'lp-lcp',label:'e스포츠 · LCP',league:'LCP',sport:'esports',game:'lol',verified:true,lp:'LCP/{y} Season/%',wiki:'LCP/{y}_Season',scopeText:'스플릿·플레이오프'},
  // 예전에 추가한 롤드컵 달력(lolesports 공식 페이지) 갱신용. 새 추가는 위 lp-worlds를 쓴다.
  {id:'riot-worlds',label:'e스포츠 · 롤드컵',league:'Worlds',sport:'esports',game:'lol',verified:true,hidden:true},
  // ESPN 공개 데이터(키 불필요). espn: ESPN 경로의 종목 이름(기본 soccer). 2026-12-12 실측으로 2026년 경기가 있는 대회만 넣었다.
  {id:'espn-epl',label:'축구 · EPL',league:'eng.1',sport:'football'},
  {id:'espn-laliga',label:'축구 · 라리가',league:'esp.1',sport:'football'},
  {id:'espn-bundesliga',label:'축구 · 분데스리가',league:'ger.1',sport:'football'},
  {id:'espn-seriea',label:'축구 · 세리에 A',league:'ita.1',sport:'football'},
  {id:'espn-ligue1',label:'축구 · 리그 1',league:'fra.1',sport:'football'},
  {id:'espn-championship',label:'축구 · EFL 챔피언십',league:'eng.2',sport:'football'},
  {id:'espn-eredivisie',label:'축구 · 에레디비시',league:'ned.1',sport:'football'},
  {id:'espn-primeira',label:'축구 · 프리메이라 리가',league:'por.1',sport:'football'},
  {id:'espn-scotland',label:'축구 · 스코티시 프리미어십',league:'sco.1',sport:'football'},
  {id:'espn-turkey',label:'축구 · 쉬페르 리그',league:'tur.1',sport:'football'},
  {id:'espn-belgium',label:'축구 · 벨기에 프로 리그',league:'bel.1',sport:'football'},
  {id:'espn-jleague',label:'축구 · J리그',league:'jpn.1',sport:'football'},
  {id:'espn-csl',label:'축구 · 중국 슈퍼리그',league:'chn.1',sport:'football'},
  {id:'espn-saudi',label:'축구 · 사우디 프로리그',league:'ksa.1',sport:'football'},
  {id:'espn-aleague',label:'축구 · A리그',league:'aus.1',sport:'football'},
  {id:'espn-mls',label:'축구 · MLS',league:'usa.1',sport:'football'},
  {id:'espn-ligamx',label:'축구 · 리가 MX',league:'mex.1',sport:'football'},
  {id:'espn-brasileirao',label:'축구 · 브라질 세리에 A',league:'bra.1',sport:'football'},
  {id:'espn-argentina',label:'축구 · 아르헨티나 리가',league:'arg.1',sport:'football'},
  {id:'espn-ucl',label:'축구 · UEFA 챔피언스리그',league:'uefa.champions',sport:'football'},
  {id:'espn-uel',label:'축구 · UEFA 유로파리그',league:'uefa.europa',sport:'football'},
  {id:'espn-uecl',label:'축구 · UEFA 컨퍼런스리그',league:'uefa.europa.conf',sport:'football'},
  {id:'espn-acl',label:'축구 · AFC 챔피언스리그 엘리트',league:'afc.champions',sport:'football'},
  {id:'espn-libertadores',label:'축구 · 코파 리베르타도레스',league:'conmebol.libertadores',sport:'football'},
  {id:'espn-worldcup',label:'축구 · FIFA 월드컵',league:'fifa.world',sport:'football'},
  {id:'espn-facup',label:'축구 · FA컵',league:'eng.fa',sport:'football'},
  {id:'espn-copadelrey',label:'축구 · 코파 델 레이',league:'esp.copa_del_rey',sport:'football'},
  {id:'mlb',label:'야구 · MLB',league:'mlb',sport:'baseball'},
  {id:'espn-nba',label:'농구 · NBA',league:'nba',sport:'basketball',espn:'basketball',format:'48분',monthly:true},
  {id:'espn-wnba',label:'농구 · WNBA',league:'wnba',sport:'basketball',espn:'basketball',format:'40분'},
  {id:'espn-nhl',label:'아이스하키 · NHL',league:'nhl',sport:'hockey',espn:'hockey',format:'60분',monthly:true},
  {id:'espn-nfl',label:'미식축구 · NFL',league:'nfl',sport:'americanfootball',espn:'football',format:'60분'},
  // 2026-12-12 사용자 결정: 공개 무료 출처가 없는 리그(KBO 등)는 API-Sports(api-sports.io) 키 하나로 받는다. 키는 서버 환경변수 API_SPORTS_KEY에만 둔다.
  {id:'as-kbo',label:'야구 · KBO',league:'5',sport:'baseball',api:'baseball',needsKey:'API_SPORTS_KEY'},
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
// 사용자 결정(2026-12-13): 팀 배지·달력에는 가장 짧은 팀 약칭을 쓴다. TheSportsDB의 약칭(strTeamShort)은 비어 있거나 틀린 것이 있어
// (예: 롯데 자이언츠가 'LG') 국내 리그(KBO·KBL·K리그1) 구단은 흔히 쓰는 약칭 표를 둔다. 표에 없으면 팀 이름을 그대로 쓴다.
const domesticShort={'doosan bears':'두산','hanwha eagles':'한화','kia tigers':'KIA','kiwoom heroes':'키움','kt wiz':'KT','kt wiz suwon':'KT','lg twins':'LG','lotte giants':'롯데','nc dinos':'NC','samsung lions':'삼성','ssg landers':'SSG',
  'anyang jung kwan jang red boosters':'정관장','busan kcc egis':'KCC','changwon lg sakers':'LG','daegu kogas pegasus':'가스공사','goyang sono skygunners':'소노','seoul samsung thunders':'삼성','seoul sk knights':'SK','suwon kt sonicboom':'KT','ulsan hyundai mobis phoebus':'현대모비스','wonju db promy':'DB',
  'bucheon fc 1995':'부천','daejeon hana citizen':'대전','fc anyang':'안양','fc seoul':'서울','gangwon fc':'강원','gimcheon sangmu':'김천','gwangju fc':'광주','incheon united':'인천','jeju sk':'제주','jeonbuk hyundai motors':'전북','pohang steelers':'포항','ulsan hd':'울산','ulsan hyundai':'울산','suwon fc':'수원FC','suwon samsung bluewings':'수원','daegu fc':'대구'};
const tsShort=name=>domesticShort[String(name).trim().toLowerCase()]||kboName(name);
// Leaguepedia 약칭(Teams.Short)이 없을 때: 단어 첫 글자를 대문자로 이어 쓴다(예: Ninjas in Pyjamas.CN → NIP).
const lpInitials=name=>{const w=String(name).replace(/\.[A-Za-z]+$/,'').split(/[\s-]+/).filter(Boolean);return w.length>1?w.map(x=>x[0]).join('').toUpperCase().slice(0,5):String(name).slice(0,8);};
const fail=(status,message)=>Object.assign(new Error(message),{status});
const aliases={'Arsenal':'아스널','Tottenham Hotspur':'토트넘','Manchester City':'맨체스터 시티','Manchester United':'맨체스터 유나이티드','Liverpool':'리버풀','Chelsea':'첼시','Real Madrid':'레알 마드리드','Barcelona':'바르셀로나','Bayern Munich':'바이에른 뮌헨'};
const kstDate=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
// 2026-12-12 사용자 결정: 목록에 없는 대회도 API-Sports 무료 키 하나로 이름 검색해 받는다. 호스트는 아래 표에서만 고르고,
// 대회 ID는 숫자만 허용한다(사용자 입력 URL은 만들지 않는다). provider ID 형식: as:<종목>:<리그 번호>
const apiSportsKinds={football:{host:'v3.football',ko:'축구',format:'90분',homeFirst:true},baseball:{host:'v1.baseball',ko:'야구',format:'9이닝'},basketball:{host:'v1.basketball',ko:'농구',format:'4쿼터',homeFirst:true},hockey:{host:'v1.hockey',ko:'아이스하키',format:'3피리어드',homeFirst:true},volleyball:{host:'v1.volleyball',ko:'배구',format:'세트제',homeFirst:true},handball:{host:'v1.handball',ko:'핸드볼',format:'60분',homeFirst:true},rugby:{host:'v1.rugby',ko:'럭비',format:'80분',homeFirst:true}};
// 한국어로 부르는 대회 이름 → API-Sports 검색어(영문).
const searchAliases={'K리그':'K League','케이리그':'K League','K리그1':'K League 1','KBL':'KBL','한국프로농구':'KBL','V리그':'V-League','브이리그':'V-League','한국프로배구':'V-League','일본프로야구':'NPB','NPB':'NPB','J리그':'J1 League','제이리그':'J1 League','NBA':'NBA','미국프로농구':'NBA','NHL':'NHL','챔피언스리그':'Champions League','챔스':'Champions League','리그앙':'Ligue 1','에레디비시':'Eredivisie','MLS':'Major League Soccer','CPBL':'CPBL','대만프로야구':'CPBL','중국슈퍼리그':'Super League','유로파리그':'Europa League','KBO':'KBO','한국프로야구':'KBO','크보':'KBO'};
// 2026-12-12 사용자 결정: 무료 요금제로 최신 시즌이 막힌 대회는 TheSportsDB 무료 키로 '오늘부터 2주' 일정만 받는다(과금 없음 우선, 속도는 느려도 됨).
// 무료 키는 날짜별 최대 3경기만 주므로 받은 범위를 화면에 그대로 표시한다. provider ID 형식: ts:<리그 번호>
const TSDB_DAYS=14,TSDB_PER_DAY=3;
// 2026-12-12 사용자 결정: 무료 API로 받을 수 있는 종목만 고정으로 지원하고, 그 밖의 종목은 이유를 밝혀 거절한다.
export const SUPPORTED_SPORTS_TEXT='받을 수 있는 종목: 축구·야구·농구·아이스하키·미식축구, e스포츠는 LoL(LCK·MSI·롤드컵 등)뿐입니다.';
const unsupportedSports=[[/골프|PGA|LPGA|KLPGA|KPGA|마스터스/i,'골프'],[/테니스|윔블던|ATP|WTA|롤랑가로스/i,'테니스'],[/F1|포뮬러|모터스포츠|나스카|NASCAR|MotoGP/i,'모터스포츠'],[/UFC|격투|복싱|권투|MMA|씨름/i,'격투기'],[/배드민턴|탁구|당구|볼링|육상|수영|마라톤|사이클|양궁|펜싱|유도|태권도|쇼트트랙|스케이트|스키/i,'개인 종목'],[/크리켓|IPL/i,'크리켓'],[/발로란트|VALORANT|오버워치|배틀그라운드|PUBG|스타크래프트|카트라이더|피파온라인|FC ?온라인|철권|도타|DOTA|CS2|카운터 ?스트라이크/i,'LoL 외 e스포츠']];
const tsdbScope=`무료 범위: 오늘부터 ${TSDB_DAYS}일 동안의 경기만 받아옵니다. 하루에 경기가 ${TSDB_PER_DAY}개를 넘는 날은 일부 경기가 빠질 수 있습니다.`;
const tsdbSports={football:'Soccer',baseball:'Baseball',basketball:'Basketball',hockey:'Ice Hockey',volleyball:'Volleyball',handball:'Handball',rugby:'Rugby'};
const tsdbKo={Soccer:'축구',Baseball:'야구',Basketball:'농구','Ice Hockey':'아이스하키',Volleyball:'배구',Handball:'핸드볼',Rugby:'럭비'};
const tsdbKind={Soccer:'football',Baseball:'baseball',Basketball:'basketball','Ice Hockey':'hockey',Volleyball:'volleyball',Handball:'handball',Rugby:'rugby'};
function provider(id){
  const t=/^ts:(\d{1,8})$/.exec(String(id));
  if(t)return {id,label:`리그 ${t[1]}`,league:t[1],sport:'football',tsdb:true,dynamic:true};
  const m=/^as:([a-z]+):(\d{1,8})$/.exec(String(id));
  if(m&&apiSportsKinds[m[1]])return {id,label:`${apiSportsKinds[m[1]].ko} · 리그 ${m[2]}`,league:m[2],sport:m[1],api:m[1],needsKey:'API_SPORTS_KEY',dynamic:true};
  const p=registry.find(p=>p.id===id);if(!p)throw fail(400,'지원하지 않는 대회입니다. 목록에서 선택해 주세요.');return {...p};
}
// 무료 범위(TheSportsDB, 오늘부터 2주) 대회. 시즌 달에만 고를 수 있고, 비시즌이면 이유와 개막 시기를 보여 준다.
// V리그는 무료 데이터에 팀만 있고 시즌 중 경기가 비어 있어(2026-12-13 남녀 0경기 확인) 넣지 않았다.
const twoWeeksLeagues=[
  {id:'ts:4689',sport:'football',competition:'K리그1',months:[2,3,4,5,6,7,8,9,10,11],opens:'2월'},
  {id:'ts:4830',sport:'baseball',competition:'KBO 리그',months:[3,4,5,6,7,8,9,10],opens:'3월'},
  {id:'ts:5124',sport:'basketball',competition:'KBL',months:[10,11,12,1,2,3,4,5],opens:'10월'},
];
const sportKo={football:'축구',baseball:'야구',basketball:'농구',hockey:'아이스하키',americanfootball:'미식축구',esports:'e스포츠'};
// 사용자 결정(2026-12-13): 지금 받을 경기가 없는 대회(비시즌 등)는 추가 목록에서 아예 뺀다.
export function providerList(){return providerListAll().filter(p=>p.available!==false);}
export function providerListAll(){
  const month=Number(kstDate().slice(5,7));
  return [...providerListBase().map(p=>({...p,range:'2026 전체',available:p.ready!==false})),...twoWeeksLeagues.map(l=>{const available=l.months.includes(month);
    return {id:l.id,label:`${sportKo[l.sport]} · ${l.competition}`,competition:l.competition,sport:l.sport,ready:true,scope:'twoWeeks',range:'오늘부터 2주',note:tsdbScope,available,availability:available?'':`지금은 ${l.competition} 비시즌이라 받을 경기가 없습니다(${l.opens} 개막 예정).`};})];
}
function providerListBase(){return registry.filter(p=>!p.hidden&&!p.needsKey).map(p=>({...p,competition:p.label.split(' · ')[1],ready:p.needsKey?true:p.verified||p.sport!=='esports'||!!process.env.PANDASCORE_TOKEN,note:p.needsKey?(process.env[p.needsKey]?'API-Sports 공개 일정 · 정규 시즌·포스트시즌 포함':'일정 제공처 연결 대기 중'):p.lp?`Leaguepedia 공개 일정 · ${p.scopeText} 포함`:p.verified?'2026 공식 참가팀 19개 · 팀별 경기 시각까지 확인 후 추가':p.sport==='esports'?'LoL · '+p.label.split(' · ')[1]+(process.env.PANDASCORE_TOKEN?' / 대회별 참가 팀을 조회합니다.':' / 자동 수집을 위한 서버 API 연결 설정이 필요합니다.'):p.sport==='baseball'?'MLB Stats API · 시범 경기, 정규 시즌 및 포스트시즌 포함':'ESPN 공개 데이터 · 2026년 전체 일정'})).map(({lp,wiki,scopeText,...p})=>p);}
export function createCollectors(fetchImpl=fetch,{shared=null,tsdbGapMs=10000,tsdbBudgetMs=42000,lpRetryMs=5000}={}){
  const cache=new Map(),riot=createRiotCollector(fetchImpl),apiSportsUsage=new Map();
  async function get(url,panda=false,extra=null){
    if(panda&&!process.env.PANDASCORE_TOKEN)throw fail(503,'LoL 자동 수집을 사용하려면 서버의 PANDASCORE_TOKEN 설정이 필요합니다. 현재 수록된 T1 달력은 계속 이용할 수 있습니다.');
    const key=url;const old=cache.get(key);if(old&&old.until>Date.now())return old.promise;
    if(cache.size>100)cache.delete(cache.keys().next().value);
    const promise=(async()=>{
      try{
        const r=await fetchImpl(url,{headers:panda?{Authorization:`Bearer ${process.env.PANDASCORE_TOKEN}`}:{Accept:'application/json','User-Agent':'MATCHDAY/1.0 (schedule calendar)',...(extra||{})},signal:AbortSignal.timeout(20000),redirect:'error'});
        if([401,403].includes(r.status))throw fail(502,'일정 제공처가 접근을 거절했습니다(서버 키 오류 또는 요금제 제한). 운영자가 설정을 확인해야 합니다.');
        if(r.status===429)throw Object.assign(fail(503,'무료 API 요청 속도 제한에 걸렸습니다(짧은 시간에 요청이 몰림). 2~5분 뒤 다시 시도해 주세요.'),{rateLimited:true});
        if(!r.ok)throw fail(502,'일정 제공처가 정상 응답하지 않았습니다. 기존 데이터는 유지됩니다.');
        if(Number(r.headers.get('content-length'))>12*1024*1024)throw fail(502,'일정 제공처의 응답이 너무 큽니다.');
        const raw=await r.text();if(raw.length>12*1024*1024)throw fail(502,'일정 제공처의 응답이 너무 큽니다.');
        return JSON.parse(raw);
      }catch(e){cache.delete(key);if(e.status)throw e;throw fail(502,'일정 제공처 서버에 연결하지 못했습니다(제공처 일시 장애 또는 네트워크 문제). 잠시 후 다시 시도해 주세요.');}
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
      if(count>=90)throw fail(503,'무료 API 하루 조회 한도를 넘었습니다(종목당 하루 100회). 내일 다시 시도해 주세요. 다른 사용자가 이미 찾은 대회는 저장된 정보로 계속 받을 수 있습니다.');
      apiSportsUsage.set(p.api,{day,count:count+1});
    }
    const d=await get(url,false,{'x-apisports-key':key});
    const errors=d?.errors&&(Array.isArray(d.errors)?d.errors:Object.values(d.errors));
    if(errors?.length){
      const text=errors.join(' ');
      if(/plan|season/i.test(text))throw fail(503,params.season?`무료 API 범위를 넘었습니다: 무료 요금제는 2024년 시즌까지만 제공해 ${params.season}년 일정은 받을 수 없습니다. 올해 일정은 대회를 다시 찾아 '오늘부터 2주(무료 범위)' 대회를 골라 주세요.`:'무료 API 범위를 넘었습니다: 무료 요금제로는 이 정보를 받을 수 없습니다.');
      if(/limit|request/i.test(text))throw fail(503,'무료 API 하루 조회 한도를 넘었습니다(종목당 하루 100회). 내일 다시 시도해 주세요.');
      throw fail(502,'API-Sports가 요청을 거절했습니다. 서버의 API 키를 확인해 주세요.');
    }
    if(!Array.isArray(d?.response))throw fail(502,'API-Sports 응답 형식이 변경됐습니다.');
    if(shared&&d.response.length)await shared.put(sharedKey,d.response);
    return d.response;
  }
  // TheSportsDB 무료 키: 경로는 아래 목록에서만 고르고, 요청은 10초 간격으로 천천히 보낸다(429 차단 방지).
  let tsdbLast=0;
  async function tsdb(path,params){
    if(!['lookupleague.php','search_all_leagues.php','search_all_teams.php','eventsday.php'].includes(path))throw fail(400,'지원하지 않는 요청입니다.');
    const query=new URLSearchParams(params),rawKey=('tsdb/'+path+'?'+query).toLowerCase().replace(/\+/g,'%20');
    // 긴 이름·특수문자는 공용 캐시 키 규칙(영소문자·숫자 200자)에 맞게 해시로 바꾼다.
    const sharedKey=/^[a-z0-9:/?=&._%-]{1,200}$/.test(rawKey)?rawKey:'tsdb/'+path+'?h='+createHash('sha1').update(rawKey).digest('hex'),maxAge=(path==='eventsday.php'?3:168)*3600000;
    const stored=shared&&await shared.get(sharedKey,maxAge);
    if(Array.isArray(stored))return stored;
    const url=`https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(process.env.THESPORTSDB_KEY||'123')}/${path}?${query}`;
    if(!cache.has(url)||cache.get(url).until<Date.now()){const waitMs=tsdbLast+tsdbGapMs-Date.now();if(waitMs>20000)throw fail(503,'무료 일정 조회 요청이 몰려 있습니다. 잠시 후 다시 시도해 주세요.');tsdbLast=Math.max(Date.now(),tsdbLast+tsdbGapMs);if(waitMs>0)await new Promise(r=>setTimeout(r,waitMs));}
    // 실측(2026-12-12): 무료 키는 짧은 시간에 약 12회 요청하면 120초 동안 막힌다(Retry-After 120). 5.5초 간격으로도 두 번째 묶음에서 막혀 10초 간격으로 보낸다.
    const d=await get(url,false,{});
    const rows=d?.events??d?.teams??d?.leagues??d?.countries??d?.countrys??[];
    if(!Array.isArray(rows))throw fail(502,'TheSportsDB 응답 형식이 변경됐습니다.');
    // 날짜별 경기는 '없음'도 저장하지만, 대회·팀 목록이 비어 있으면(일시 제한 등) 7일 동안 굳지 않게 저장하지 않는다.
    if(shared&&(rows.length||path==='eventsday.php'))await shared.put(sharedKey,rows);
    return rows;
  }
  async function tsdbLeague(p){
    const [l]=await tsdb('lookupleague.php',{id:p.league});
    if(!l?.strLeague||String(l.idLeague)!==p.league)throw fail(422,'TheSportsDB에서 이 대회를 찾지 못했습니다.');
    const sport=tsdbKind[l.strSport]?l.strSport:'Soccer';
    return {...p,name:String(l.strLeague).slice(0,60),sportName:sport,sport:tsdbKind[sport],label:`${tsdbKo[sport]} · ${String(l.strLeague).slice(0,60)}`};
  }
  // Leaguepedia는 짧은 시간에 요청이 몰리면 막으므로, 받은 일정은 공용 캐시(3시간)와 메모리(10분)에 두고 막히면 한 번만 다시 시도한다.
  // 보안 점검 반영: 조회 연도는 2024~2027로 좁히고(외부 요청 남용 방지), 같은 대회를 동시에 요청하면 진행 중인 조회 하나를 함께 쓴다.
  const lpMemory=new Map(),lpPending=new Map();
  function lpRows(p,year){
    if(!Number.isInteger(year)||year<2024||year>2027)return Promise.reject(fail(400,'LoL 일정은 2024~2027년만 조회할 수 있습니다.'));
    const key=`lp/${p.id}/${year}`,mem=lpMemory.get(key);
    if(mem&&Date.now()-mem.at<600000)return Promise.resolve(mem.rows);
    if(!lpPending.has(key))lpPending.set(key,lpFetch(p,year,key).finally(()=>lpPending.delete(key)));
    return lpPending.get(key);
  }
  // 팀 약칭: Leaguepedia Teams 표의 Short를 한 번에 받아 공용 캐시(7일)·메모리에 둔다. 실패하면 첫 글자 약칭으로 대신한다.
  const lpShortMemory=new Map();
  async function lpShorts(p,year,rows){
    const key=`lp/shorts/${p.id}/${year}`,mem=lpShortMemory.get(key);
    if(mem&&Date.now()-mem.at<3*3600000)return mem.map;
    const map=new Map(),stored=shared&&await shared.get(key,7*24*3600000);
    // 보안 점검 반영: 공용 캐시에서 읽은 값도 [이름,약칭] 형식과 약칭 규칙을 다시 확인한다.
    if(Array.isArray(stored)&&stored.length){for(const e of stored)if(Array.isArray(e)&&typeof e[0]==='string'&&typeof e[1]==='string'&&/^[A-Za-z0-9.]{1,6}$/.test(e[1]))map.set(e[0].toLowerCase(),e[1]);}
    else{
      const names=[...new Set(rows.flatMap(r=>[lpTeam(p,r.Team1),lpTeam(p,r.Team2)]).filter(t=>t?.raw).map(t=>t.raw))].filter(n=>/^[^"\\]{1,60}$/.test(n)).slice(0,100);
      if(names.length)try{
        const q=new URLSearchParams({action:'cargoquery',format:'json',tables:'Teams',fields:'Name,Short',where:`Name IN (${names.map(n=>`"${n}"`).join(',')})`,limit:'500'});
        let d=await get('https://lol.fandom.com/api.php?'+q);
        if(d?.error){await new Promise(r=>setTimeout(r,lpRetryMs));d=await get('https://lol.fandom.com/api.php?'+q);}
        for(const {title:t} of Array.isArray(d?.cargoquery)?d.cargoquery:[])if(typeof t?.Name==='string'&&/^[A-Za-z0-9.]{1,6}$/.test(t.Short||''))map.set(t.Name.toLowerCase(),t.Short);
        // 일부 팀만 받은 결과는 공용 캐시(7일)에 넣지 않는다(빠진 팀이 오래 첫 글자 약칭으로 남지 않게).
        if(map.size&&map.size>=names.length&&shared)await shared.put(key,[...map]);
      }catch{}
    }
    // 받지 못한(요청 제한 등) 결과는 3시간 기억하지 않고 2분 뒤 다시 시도한다.
    lpShortMemory.set(key,{at:map.size?Date.now():Date.now()-3*3600000+120000,map});return map;
  }
  const lpShortOf=(shorts,t)=>/^x[0-9a-f]{10}$/.test(t.id)?(shorts.get(String(t.raw||t.ko).toLowerCase())||lpInitials(t.ko)):t.id;
  async function lpFetch(p,year,key){
    const stored=shared&&await shared.get(key,3*3600000);
    if(Array.isArray(stored)&&stored.length){lpMemory.set(key,{at:Date.now(),rows:stored});return stored;}
    const rows=[],page=p.lp.replace('{y}',String(year));
    for(let offset=0;offset<1500;offset+=500){
      const q=new URLSearchParams({action:'cargoquery',format:'json',tables:'MatchSchedule',fields:'MatchId,Team1,Team2,DateTime_UTC,OverviewPage,Tab,Team1Score,Team2Score,Winner,BestOf',where:`OverviewPage LIKE "${page}"`,order_by:'DateTime_UTC',limit:'500',offset:String(offset)});
      let d=await get('https://lol.fandom.com/api.php?'+q);
      if(d?.error){await new Promise(r=>setTimeout(r,lpRetryMs));d=await get('https://lol.fandom.com/api.php?'+q);}
      if(d?.error)throw fail(503,'무료 API 요청 속도 제한에 걸렸습니다(Leaguepedia가 잠시 응답을 제한함). 1~2분 뒤 다시 시도해 주세요.');
      if(!Array.isArray(d?.cargoquery))throw fail(502,'Leaguepedia 일정 응답 형식이 변경됐습니다.');
      const batch=d.cargoquery.map(x=>x.title||{});rows.push(...batch);
      if(batch.length<500){
        const list=rows.filter(r=>r.MatchId&&!/showmatch/i.test(r.OverviewPage||''));
        if(list.length){lpMemory.set(key,{at:Date.now(),rows:list});if(shared)await shared.put(key,list);}
        return list;
      }
    }
    throw fail(502,'응답이 수집 한도를 넘었습니다. 불완전한 일정은 저장하지 않습니다.');
  }
  // LCK 팀은 한국어 이름과 고정 ID, 그 밖의 팀은 영문 이름과 이름 해시 ID를 쓴다(국제 대회에서도 LCK 팀은 같은 ID).
  // LCK 달력은 기존 ID를 그대로 유지한다(재수집 때 메모 보존).
  const lpTeam=(p,name)=>{const n=String(name||'').trim();if(!n||/^TBD$/i.test(n))return null;if(p.id==='lp-lck')return lckTeam(n);return lckByName.get(n.toLowerCase())||{id:'x'+createHash('sha1').update(n.toLowerCase()).digest('hex').slice(0,10),raw:n,ko:n.replace(/\s*\([^)]*\)$/,'').slice(0,60)||n.slice(0,60)};};
  async function liveTeams(id,year){
    const p=provider(id);
    if(p.lp){
      const map=new Map();
      const rows=await lpRows(p,year),shorts=await lpShorts(p,year,rows);
      for(const r of rows)for(const name of [r.Team1,r.Team2]){const t=lpTeam(p,name);if(t)map.set(t.id,{id:t.id,name:t.ko,code:lpShortOf(shorts,t)});}
      if(!map.size)throw fail(422,`${year}년 ${p.label.split(' · ')[1]} 참가 팀을 찾지 못했습니다. 아직 대진이 발표되지 않았을 수 있습니다.`);
      const order=lckTeams.map(([id])=>id),rank=t=>order.indexOf(t.id)+1||99;
      return [...map.values()].sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name));
    }
    if(p.tsdb){
      const l=await tsdbLeague(p);
      const rows=await tsdb('search_all_teams.php',{l:l.name});
      const list=rows.filter(t=>/^\d{1,12}$/.test(String(t.idTeam))&&t.strTeam&&String(t.idLeague)===p.league&&!allStarTeam.test(t.strTeam)).map(t=>({id:String(t.idTeam),name:kboName(t.strTeam),code:tsShort(t.strTeam)}));
      if(!list.length)throw fail(422,`${l.name} 참가 팀을 찾지 못했습니다.`);
      return list.sort((a,b)=>a.name.localeCompare(b.name,'ko'));
    }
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
    const d=await get(`https://site.api.espn.com/apis/site/v2/sports/${p.espn||(p.sport==='baseball'?'baseball':'soccer')}/${p.league}/teams?limit=100`);
    const rows=d.sports?.[0]?.leagues?.[0]?.teams;if(!Array.isArray(rows))throw fail(502,'팀 목록 응답 형식이 변경됐습니다.');
    // 'TBD Home/Away' 같은 자리표시 팀은 빼고, 약칭이 길거나 띄어 쓴 것(예: 'Worcester Ci')은 첫 글자 약칭으로 줄인다.
    return rows.filter(({team:t})=>!/^TBD\b/i.test(t.displayName||'')).map(({team:t})=>({id:String(t.id),name:aliases[t.displayName]?`${aliases[t.displayName]} (${t.displayName})`:t.displayName,code:/^[A-Za-z0-9&.]{1,5}$/.test(t.abbreviation||'')?t.abbreviation:lpInitials(t.displayName||String(t.id))}));
  }
  // 목록에 없는 대회 이름을 API-Sports 각 종목에서 검색한다(검색어는 영문·숫자만, 결과는 1시간 캐시).
  async function search(query){
    const raw=String(query||'').trim().slice(0,40);
    const off=unsupportedSports.find(([words])=>words.test(raw));
    if(off)throw fail(422,`${off[1]}은(는) 무료 API로 일정을 받을 수 있는 종목이 아니어서 지원하지 않습니다. ${SUPPORTED_SPORTS_TEXT}`);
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
    if(!found.length)throw fail(404,`'${raw.slice(0,20)}'와 이름이 맞는 대회를 무료 API에서 찾지 못했습니다. ${SUPPORTED_SPORTS_TEXT} 영문 이름(예: K League, NBA)으로도 찾아 보세요.`);
    found.sort((a,b)=>b.score-a.score);
    // 올해 일정은 무료 요금제로 막히므로, 같은 나라·종목의 TheSportsDB 대회를 찾아 '오늘부터 2주' 무료 범위로 함께 보여 준다.
    const norm=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,''),pairs=new Map();
    for(const f of found.slice(0,3)){const c=f.country.replace(/-/g,' ').trim(),sp=tsdbSports[f.sport];if(c&&sp&&!/^world$/i.test(c))pairs.set(c+'|'+sp,{country:c,sport:sp,names:[...(pairs.get(c+'|'+sp)?.names||[]),f.competition]});}
    for(const {country,sport,names} of pairs.values()){
      try{
        for(const l of await tsdb('search_all_leagues.php',{c:country,s:sport})){
          if(!/^\d{1,8}$/.test(String(l.idLeague))||!l.strLeague)continue;
          const own=[l.strLeague,...String(l.strLeagueAlternate||'').split(',')].map(norm).filter(x=>x.length>=3);
          const hit=names.map(norm).find(n=>n.length>=3&&own.some(o=>o.includes(n)||n.includes(o)))||own.some(o=>o.includes(norm(term)));
          if(!hit||found.some(x=>x.id==='ts:'+l.idLeague))continue;
          found.push({id:'ts:'+l.idLeague,label:`${tsdbKo[sport]} · ${String(l.strLeague).slice(0,60)}`,competition:String(l.strLeague).slice(0,60),sport:tsdbKind[sport],country,ready:true,note:tsdbScope,scope:'twoWeeks',score:10+(norm(l.strLeague).includes(norm(term))?1:0)});
        }
      }catch{}
    }
    return found.sort((a,b)=>b.score-a.score).slice(0,5).map(({score,...p})=>p);
  }
  async function teams(id,year){
    if(provider(id).tsdb)return liveTeams(id,year);if(id==='riot-worlds')return riot.teams(year);
    try{return await liveTeams(id,year);}catch(error){
      try{
        const saved=JSON.parse(await readFile(new URL('../data/team-catalogs/'+id+'-'+year+'.json',import.meta.url),'utf8'));
        if(saved.provider!==id||saved.year!==year||!saved.teams?.length)throw error;
        return saved.teams.map(t=>({...t,name:aliases[t.name]?aliases[t.name]+' ('+t.name+')':t.name,cached:true,catalogCheckedAt:saved.checkedAt}));
      }catch{throw error;}
    }
  }
  async function collectLp(p,{teamId,year,color}){
    if(!Number.isInteger(year)||year<2020||year>2035||typeof teamId!=='string'||!/^[A-Za-z0-9]{1,20}$/.test(teamId)||!/^#[0-9a-f]{6}$/i.test(color))throw fail(400,'연도·팀·색상을 확인해 주세요.');
    const rows=await lpRows(p,year),shorts=await lpShorts(p,year,rows),map=new Map(),matches=[],seen=new Set(),comp=p.label.split(' · ')[1];let skipped=0,selected;
    for(const r of rows){
      const a=lpTeam(p,r.Team1),b=lpTeam(p,r.Team2);
      if(!a||!b||(a.id!==teamId&&b.id!==teamId))continue;
      selected=a.id===teamId?a:b;
      const time=r['DateTime UTC'],precision=Number(r['DateTime UTC__precision']||0);
      if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time||'')||precision>0||a.id===b.id||/^TBD$/i.test(r.Team1+r.Team2)){skipped++;continue;}
      const id='lp-'+createHash('sha1').update(r.MatchId).digest('hex').slice(0,16);
      if(seen.has(id))continue;seen.add(id);
      for(const t of [a,b])map.set(t.id,{id:t.id,name:t.ko,shortName:lpShortOf(shorts,t),color:'#17365d'});
      const s1=Number(r.Team1Score),s2=Number(r.Team2Score),done=!!r.Winner&&r.Team1Score!==''&&r.Team2Score!==''&&Number.isInteger(s1)&&Number.isInteger(s2);
      const page=String(r.OverviewPage).split('/').slice(p.id==='lp-lck'||/^L[A-Z]{2}\//.test(r.OverviewPage)?2:1).join('/');
      matches.push({id,startsAt:time.replace(' ','T')+'Z',team1:a.id,team2:b.id,status:done?'completed':'scheduled',score1:done?s1:null,score2:done?s2:null,stage:([lckStage[page]||page,r.Tab].filter(Boolean).join(' · ')||comp).slice(0,80),format:'BO'+(Number(r.BestOf)||3)});
    }
    if(!selected)throw fail(400,'해당 대회에서 팀을 찾지 못했습니다.');
    if(!matches.length)throw fail(422,'선택한 연도에 시작 시각이 확정된 경기가 없습니다. 발표되지 않은 일정은 만들지 않습니다.');
    matches.sort((x,y)=>Date.parse(x.startsAt)-Date.parse(y.startsAt));
    return {version:1,id:`auto-${p.id}-${teamId}-${year}`,title:`${year} ${comp}`,subtitle:selected.ko,sport:'esports',season:String(year),isDemo:false,defaultTeam:teamId,defaultTeamLabel:lpShortOf(shorts,selected),displayColor:color,
      coverage:`${selected.ko} · ${year} ${comp} 전체(${p.scopeText} 등) ${matches.length}경기${skipped?' · 시간/대진 미확정 '+skipped+'경기 제외':''}`,verifiedAt:kstDate(),sourceName:'Leaguepedia (lol.fandom.com)',sourceUrl:'https://lol.fandom.com/wiki/'+p.wiki.replace('{y}',String(year)),
      timeNote:'추가 및 새로고침 시 자동 수집합니다. Leaguepedia의 UTC 시각을 한국 시간으로 표시하며 시간 미확정 경기는 제외합니다.',collectedAt:new Date().toISOString(),syncSource:{providerId:p.id,teamId,year,color},teams:[...map.values()],matches};
  }
  // 오늘(KST)부터 14일을 하루씩 천천히 조회해 선택한 팀 경기만 모은다. 받은 범위와 빠졌을 수 있는 날을 그대로 적는다.
  async function collectTsdb(base,{teamId,color}){
    if(typeof teamId!=='string'||!/^\d{1,12}$/.test(teamId)||typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))throw fail(400,'팀·색상을 확인해 주세요.');
    const p=await tsdbLeague(base),list=await liveTeams(base.id),selected=list.find(t=>t.id===teamId);
    if(!selected)throw fail(400,'해당 대회에서 팀을 찾지 못했습니다.');
    const homeFirst=p.sport!=='baseball',start=kstDate(),days=[...Array(TSDB_DAYS)].map((_,i)=>new Date(Date.parse(start+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
    const map=new Map(),matches=[],seen=new Set();let fullDays=0,skipped=0;
    const deadline=Date.now()+tsdbBudgetMs;
    for(const d of days){
      // 서버 실행 시간(60초) 안에 끝나지 않으면 멈춘다. 받은 날짜는 공용 DB에 남아 있어 다시 누르면 이어서 받는다.
      if(Date.now()>deadline)throw Object.assign(fail(503,'무료 범위라 하루씩 천천히 받는 중입니다. 받은 날짜는 저장해 두었으니 잠시 후 다시 추가하기를 누르면 이어서 받아옵니다.'),{code:'continue'});
      let events;
      try{events=await tsdb('eventsday.php',{d,l:p.league});}
      catch(e){if(!e.rateLimited)throw e;throw Object.assign(fail(503,'무료 API 요청 속도 제한에 걸려 2분 동안 기다린 뒤 이어서 받습니다. 받은 날짜는 저장해 두었습니다.'),{code:'continue',retryAfter:125});}
      if(events.length>=TSDB_PER_DAY)fullDays++;
      for(const e of events){
        const home=String(e.idHomeTeam||''),away=String(e.idAwayTeam||''),id=String(e.idEvent||'');
        if(![home,away].includes(teamId)||!/^\d{1,12}$/.test(id)||seen.has(id))continue;seen.add(id);
        const ts=String(e.strTimestamp||'');
        const time=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(ts)?Date.parse(ts.slice(0,19)+'Z'):NaN;
        if(!/^\d{1,12}$/.test(home)||!/^\d{1,12}$/.test(away)||home===away||!Number.isFinite(time)){skipped++;continue;}
        const names={[home]:kboName(e.strHomeTeam||home),[away]:kboName(e.strAwayTeam||away)},pair=homeFirst?[home,away]:[away,home];
        for(const t of pair)map.set(t,{id:t,name:names[t],shortName:names[t].split(' ')[0].slice(0,20),color:'#17365d'});
        const st=String(e.strStatus||''),sc={[home]:Number.parseInt(e.intHomeScore,10),[away]:Number.parseInt(e.intAwayScore,10)};
        const status=/cancel|CANC|ABD/i.test(st)?'cancelled':/postpon|PST|susp/i.test(st)?'postponed':/^(FT|AOT|AET|PEN|Match Finished)$/i.test(st)?'completed':'scheduled';
        const scores=pair.map(t=>sc[t]);
        if(status==='completed'&&scores.some(s=>!Number.isInteger(s)||s<0||s>999)){skipped++;continue;}
        matches.push({id:'ts-'+id,startsAt:new Date(time).toISOString(),team1:pair[0],team2:pair[1],status,score1:status==='completed'?scores[0]:null,score2:status==='completed'?scores[1]:null,stage:String(e.strSeason?p.name+' '+e.strSeason:p.name).slice(0,80),format:apiSportsKinds[p.sport]?.format||'정규 경기'});
      }
    }
    if(!matches.length)throw fail(422,`오늘부터 ${TSDB_DAYS}일 동안 ${selected.name}의 경기가 없습니다. 시즌이 끝났거나(비시즌) 아직 일정이 발표되지 않았습니다. 무료 범위는 오늘부터 ${TSDB_DAYS}일뿐이라 그 뒤 경기는 받을 수 없습니다.`);
    matches.sort((x,y)=>Date.parse(x.startsAt)-Date.parse(y.startsAt));
    const year=Number(start.slice(0,4)),end=days.at(-1),md=v=>Number(v.slice(5,7))+'/'+Number(v.slice(8,10));
    return {version:1,id:`auto-ts-${p.league}-${teamId}-${year}`,title:p.name,subtitle:selected.name,sport:p.sport,season:String(year),isDemo:false,defaultTeam:teamId,defaultTeamLabel:selected.code,displayColor:color,
      coverage:`${selected.name} · ${md(start)}~${md(end)} 2주 동안 ${matches.length}경기(무료 범위)${fullDays?` · 무료 범위 상한(하루 ${TSDB_PER_DAY}경기)까지 찬 ${fullDays}일은 다른 경기가 빠졌을 수 있음`:''}${skipped?' · 시간/대진 미확정 '+skipped+'경기 제외':''}`,
      verifiedAt:start,sourceName:'TheSportsDB 무료 공개 데이터',sourceUrl:'https://www.thesportsdb.com/',
      timeNote:`무료 범위라 오늘부터 ${TSDB_DAYS}일 동안의 경기만 받아오며, 하루 ${TSDB_PER_DAY}경기를 넘는 날은 일부가 빠질 수 있습니다. 새로고침하면 그날 기준 2주로 다시 받습니다. 표시 시각은 한국 시간입니다.`,
      collectedAt:new Date().toISOString(),syncSource:{providerId:base.id,teamId,year,color},teams:[...map.values()],matches};
  }
  async function collect({providerId,teamId,year,color}){
    if(providerId==='riot-worlds')return riot.collect({teamId,year,color});
    const p=provider(providerId);
    if(p.lp)return collectLp(p,{teamId,year,color});
    if(providerId==='panda-lck'&&!process.env.PANDASCORE_TOKEN&&year===2026){
      if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))throw fail(400,'표시 색상을 확인해 주세요.');
      const d=await localLck();
      if(teamId!=='ALL'&&teamId!==d.defaultTeam)throw fail(503,'현재 저장된 일정은 T1 경기뿐입니다. 다른 팀의 전체 일정은 API 연결 후 추가할 수 있습니다.');
      const result={...d,id:'local-lck-2026-'+teamId,defaultTeamLabel:teamId,displayColor:color,subtitle:'저장된 T1 일정 · 자동 수집 아님'};if(teamId==='ALL'){delete result.defaultTeam;result.coverage='ALL · 현재 저장된 T1 관련 26경기만 표시 · LCK 전체 일정 아님';}return result;
    }
    if(p.tsdb)return collectTsdb(p,{teamId,color});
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
      const kind=p.espn||'soccer';
      url=kind==='soccer'?`https://www.espn.com/soccer/scoreboard/_/league/${p.league}`:`https://www.espn.com/${p.league}/schedule`;
      if(!Number.isInteger(year)||year<2020||year>2035)throw fail(400,'연도·팀·색상을 확인해 주세요.');
      // 한 해 경기가 1000개를 넘는 대회(NBA·NHL 등)는 달마다 나눠 받는다. 한 달도 1000개를 넘으면 불완전하므로 저장하지 않는다.
      const base=`https://site.api.espn.com/apis/site/v2/sports/${kind}/${p.league}/scoreboard?limit=1000&dates=`;
      let events=p.monthly?null:(await get(base+year)).events;
      if(!p.monthly&&!Array.isArray(events))throw fail(502,'경기 응답이 불완전합니다. 기존 데이터를 유지합니다.');
      if(p.monthly||events.length>=1000){
        events=[];
        for(let m=1;m<=12;m++){const part=(await get(base+year+String(m).padStart(2,'0'))).events;if(!Array.isArray(part)||part.length>=1000)throw fail(502,'경기 응답이 불완전합니다. 기존 데이터를 유지합니다.');events.push(...part);}
      }
      const seenEvents=new Set();
      for(const e of events){
        if(seenEvents.has(e.id))continue;seenEvents.add(e.id);
        const c=e.competitions?.[0],opponents=c?.competitors;
        if(teamId!=='ALL'&&!opponents?.some(x=>String(x.team?.id)===teamId))continue;
        if(opponents?.length!==2||c.timeValid===false||!e.date){skipped++;continue;}
        for(const x of opponents){const t=x.team;map.set(String(t.id),{id:String(t.id),name:aliases[t.displayName]||t.displayName,shortName:/^[A-Za-z0-9&.]{1,5}$/.test(t.abbreviation||'')?t.abbreviation:lpInitials(t.displayName||t.shortDisplayName||String(t.id)),color:/^[0-9a-f]{6}$/i.test(t.color)?'#'+t.color:'#17365d'});}
        const type=c.status?.type||e.status?.type||{},cancel=/cancel/i.test(type.name||''),postponed=/postpon/i.test(type.name||'');
        const status=cancel?'cancelled':postponed?'postponed':type.completed?'completed':'scheduled';
        const scores=opponents.map(x=>Number(typeof x.score==='object'?x.score.value:x.score));
        if(status==='completed'&&scores.some(s=>!Number.isInteger(s)||s<0)){skipped++;continue;}
        matches.push({id:'espn-'+e.id,startsAt:new Date(e.date).toISOString(),team1:String(opponents[0].team.id),team2:String(opponents[1].team.id),status,score1:status==='completed'?scores[0]:null,score2:status==='completed'?scores[1]:null,stage:p.label,format:p.format||(p.sport==='baseball'?'9이닝':'90분'),venue:(c.venue?.fullName||'').slice(0,120)});
      }
    }
    if(!matches.length)throw fail(422,'선택한 연도에 시작 시각이 확정된 경기가 없습니다. 발표되지 않은 일정은 만들지 않습니다.');
    return {version:1,id:`auto-${providerId.replace(/:/g,'-')}-${teamId}-${year}`,title:`${year} ${p.label.split(' · ')[1]}`,subtitle:selected.name,sport:p.sport,season:String(year),isDemo:false,...(teamId==='ALL'?{}:{defaultTeam:teamId}),defaultTeamLabel:selected.code,displayColor:color,
      coverage:`${selected.name} · ${year}년 제공처 수록 ${matches.length}경기${p.sport==='baseball'?' · 시범 경기/정규 시즌/포스트시즌 포함':''}${skipped?' · 시간/대진 미확정 '+skipped+'경기 제외':''}`,verifiedAt:kstDate(),sourceName:p.needsKey?'API-Sports (api-sports.io)':p.sport==='esports'?'PandaScore API':p.sport==='baseball'?'MLB Stats API':'ESPN 공개 경기 데이터',sourceUrl:url,
      timeNote:'추가 및 새로고침 시 자동 수집합니다. 표시 시각은 한국 시간이며 미발표·시간 미확정 경기는 제외될 수 있습니다.',collectedAt:new Date().toISOString(),syncSource:{providerId,teamId,year,color},teams:[...map.values()],matches};
  }
  return {teams,collect,search};
}
