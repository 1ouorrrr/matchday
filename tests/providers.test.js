import test from 'node:test';
import assert from 'node:assert/strict';
import {createCollectors} from '../server/providers.js';
import {providerList,providerListAll} from '../server/providers.js';
import {validateSchedule as checkSchedule} from '../server/schedule.js';
test('LCK without token allows stored team selection and T1 import without claiming live collection',async()=>{
  const previous=process.env.PANDASCORE_TOKEN;delete process.env.PANDASCORE_TOKEN;
  try{
    const c=createCollectors(()=>{throw new Error('Unexpected network request');});
    const teams=await c.teams('panda-lck',2026);
    assert.equal(teams.length,10);assert.equal(teams.find(t=>t.id==='T1').collectable,true);
    assert.equal(teams.find(t=>t.id==='GEN').collectable,false);
    const input={providerId:'panda-lck',year:2026,teamId:'T1',color:'#123456'};
    const d=await c.collect(input);
    assert.equal(d.matches.length,26);assert.equal(d.displayColor,'#123456');assert.equal(d.syncSource,undefined);
    assert.match(d.subtitle,/자동 수집 아님/);
    await assert.rejects(()=>c.collect({...input,teamId:'GEN'}),/T1 경기뿐/);
    await assert.rejects(()=>c.collect({...input,color:'bad'}),/색상/);
    await assert.rejects(()=>c.teams('panda-lck',2027),/PANDASCORE_TOKEN/);
  }finally{if(previous===undefined)delete process.env.PANDASCORE_TOKEN;else process.env.PANDASCORE_TOKEN=previous;}
});
const teams={sports:[{leagues:[{teams:[{team:{id:'359',displayName:'Arsenal',abbreviation:'ARS'}},{team:{id:'367',displayName:'Tottenham Hotspur',abbreviation:'TOT'}}]}]}]};
const events={events:[{id:'70001',date:'2026-12-12T23:30Z',competitions:[{timeValid:true,status:{type:{completed:false}},competitors:[{team:{id:'367',displayName:'Tottenham Hotspur',abbreviation:'TOT'}},{team:{id:'359',displayName:'Arsenal',abbreviation:'ARS'}}],venue:{fullName:'Test Arena'}}]}]};
test('automatic collection: maps real provider schema to portable contract and caches concurrent reads',async()=>{
  let calls=0;const collectors=createCollectors(async url=>{calls++;return new Response(JSON.stringify(url.includes('/teams')?teams:events));});
  const input={providerId:'espn-epl',teamId:'359',year:2026,color:'#123456'};
  const [a,b]=await Promise.all([collectors.collect(input),collectors.collect(input)]);
  assert.equal(calls,2);assert.equal(a.matches[0].startsAt,'2026-12-12T23:30:00.000Z');assert.equal(a.defaultTeam,'359');assert.equal(a.matches[0].team2,'359');assert.equal(a.displayColor,'#123456');assert.deepEqual({...a,collectedAt:undefined},{...b,collectedAt:undefined});
  await assert.rejects(()=>collectors.collect({...input,providerId:'http://localhost'}),/지원하지/);
});
test('baseball uses MLB team IDs, rejects incomplete data and excludes unconfirmed start times',async()=>{
  const roster={teams:[{id:119,name:'Dodgers',abbreviation:'LAD'},{id:108,name:'Angels',abbreviation:'LAA'}]};
  const game={gamePk:123,gameDate:'2026-04-01T23:00:00Z',teams:{away:{team:roster.teams[0],score:3},home:{team:roster.teams[1],score:2}},status:{abstractGameState:'Final',startTimeTBD:false},scheduledInnings:9};
  const fixture={totalGames:2,dates:[{games:[game,{...game,gamePk:124,status:{startTimeTBD:true}}]}]};
  const urls=[];
  const c=createCollectors(async url=>{urls.push(url);return Response.json(url.includes('/teams?')?roster:fixture);});
  const input={providerId:'mlb',teamId:'119',year:2026,color:'#123456'};
  const d=await c.collect(input);
  assert.ok(urls.every(url=>url.startsWith('https://statsapi.mlb.com/')));
  assert.ok(urls.some(url=>url.includes('teamId=119')&&url.includes('endDate=2026-12-31')));
  assert.equal(d.matches.length,1);assert.equal(d.matches[0].format,'9이닝');assert.equal(d.matches[0].score1,3);assert.equal(d.matches[0].status,'completed');assert.equal(d.sourceName,'MLB Stats API');
  const broken=createCollectors(async url=>Response.json(url.includes('/teams?')?roster:{...fixture,totalGames:3}));
  await assert.rejects(()=>broken.collect(input),/불완전/);
});
test('Only verified LoL competition is exposed; unverified tournaments are rejected',async()=>{
  const previous=process.env.PANDASCORE_TOKEN;process.env.PANDASCORE_TOKEN='test-only';
  try{
    assert.deepEqual(providerList().filter(p=>p.game==='lol').map(p=>p.competition),['LCK','MSI','롤드컵','First Stand','LPL','LEC','LCP']);
    const urls=[];
    const c=createCollectors(async url=>{
      urls.push(url);const u=new URL(url);
      if(u.pathname.endsWith('/leagues'))return Response.json([{id:1,name:'LCK'},{id:2,name:'MSI'},{id:3,name:'Worlds'}]);
      const id=u.searchParams.get('filter[league_id]');
      return Response.json([{id:Number(id),scheduled_at:'2026-06-01T10:00:00Z',opponents:[{opponent:{id:10,name:'T1',acronym:'T1'}},{opponent:{id:20,name:'Gen.G',acronym:'GEN'}}],status:'not_started'}]);
    });
    for(const [providerId,leagueId] of [['panda-lck','1']]){
      const d=await c.collect({providerId,teamId:'10',year:2026,color:'#123456'});
      assert.equal(d.matches[0].id,'panda-'+leagueId);assert.equal(d.sourceName,'PandaScore API');
    }
    assert.equal(urls.filter(url=>url.includes('/matches?')).length,1);
    for(const id of ['panda-msi','panda-worlds'])await assert.rejects(()=>c.teams(id,2026),/지원하지 않는 대회/);
  }finally{if(previous===undefined)delete process.env.PANDASCORE_TOKEN;else process.env.PANDASCORE_TOKEN=previous;}
});
test('automatic collection: no fabricated fixtures on empty, failed or time-unconfirmed data',async()=>{
  for(const fixture of [{events:[]},{events:[{...events.events[0],competitions:[{...events.events[0].competitions[0],timeValid:false}]}]}]){
    const c=createCollectors(async url=>new Response(JSON.stringify(url.includes('/teams')?teams:fixture)));
    await assert.rejects(()=>c.collect({providerId:'espn-epl',teamId:'359',year:2026,color:'#fa583b'}),/확정된 경기가 없습니다/);
  }
  const failed=createCollectors(async()=>new Response('{}',{status:429}));
  const fallback=await failed.teams('espn-epl',2026);
  assert.equal(fallback.length,20);assert.ok(fallback.every(t=>t.cached));
  await assert.rejects(()=>failed.teams('espn-epl',2025),/요청 속도 제한/);
  await assert.rejects(()=>failed.collect({providerId:'espn-epl',teamId:fallback[0].id,year:2026,color:'#fa583b'}),/요청 속도 제한/);
});

test('ALL imports opponents beyond the selected team without assigning a fake team ID',async()=>{
  const other={...events.events[0],id:'70002',competitions:[{timeValid:true,status:{type:{completed:false}},competitors:[{team:{id:'10',displayName:'Blue',abbreviation:'BLU'}},{team:{id:'20',displayName:'Red',abbreviation:'RED'}}]}]};
  const c=createCollectors(async url=>Response.json(url.includes('/teams')?teams:{events:[...events.events,other]}));
  const input={providerId:'espn-epl',teamId:'ALL',year:2026,color:'#123456'};
  const d=await c.collect(input);
  assert.equal(d.matches.length,2);assert.equal(d.defaultTeam,undefined);assert.equal(d.defaultTeamLabel,'ALL');
  const single=await c.collect({...input,teamId:'359'});assert.equal(single.matches.length,1);
  const {validateSchedule}=await import('../server/database.js');validateSchedule(d);
});
test('MLB ALL omits team filter and supports a full league season',async()=>{
  const roster={teams:[{id:119,name:'Dodgers',abbreviation:'LAD'},{id:108,name:'Angels',abbreviation:'LAA'}]};
  const game={gamePk:1,gameDate:'2026-04-01T23:00:00Z',teams:{away:{team:roster.teams[0]},home:{team:roster.teams[1]}},status:{startTimeTBD:false}};
  const games=Array.from({length:2500},(_,i)=>({...game,gamePk:i+1}));let scheduleUrl;
  const c=createCollectors(async url=>{if(url.includes('/teams?'))return Response.json(roster);scheduleUrl=url;return Response.json({totalGames:games.length,dates:[{games}]});});
  const d=await c.collect({providerId:'mlb',teamId:'ALL',year:2026,color:'#123456'});
  assert.equal(new URL(scheduleUrl).searchParams.has('teamId'),false);assert.equal(d.matches.length,2500);
  const {validateSchedule}=await import('../server/database.js');validateSchedule(d);
});

test('LCK collects every team from Leaguepedia, merges renamed teams and keeps stable match IDs',async()=>{
  const row=(id,t1,t2,time,page,score1='',score2='',winner='')=>({title:{MatchId:id,Team1:t1,Team2:t2,'DateTime UTC':time,'DateTime UTC__precision':'0',OverviewPage:'LCK/2026 Season/'+page,Tab:'Week 1',Team1Score:score1,Team2Score:score2,Winner:winner,BestOf:'3'}});
  const rows=[row('A_1','DRX','T1','2026-01-15 08:00:00','Cup','2','1','1'),row('A_2','Kiwoom DRX','Gen.G','2026-08-01 10:00:00','Rounds 3-4'),row('A_3','BRION','HANJIN BRION','2026-08-02 10:00:00','Rounds 3-4'),row('S_1','Team Samsung Telecom','Team CJ Entus Rolster','2026-08-04 09:00:00','Rounds 3-4/Classic Showmatch'),row('A_4','Kiwoom DRX','KT Rolster','2026-08-03','Rounds 3-4')];
  rows[4].title['DateTime UTC__precision']='1';
  const urls=[];const c=createCollectors(async url=>{urls.push(url);return Response.json({cargoquery:rows});});
  const teams=await c.teams('lp-lck',2026);
  assert.deepEqual(teams.map(t=>t.id),['T1','GEN','KT','DRX','BRO']);assert.equal(teams.find(t=>t.id==='DRX').name,'키움 DRX');
  const d=await c.collect({providerId:'lp-lck',teamId:'DRX',year:2026,color:'#123456'});
  assert.ok(urls.every(url=>url.startsWith('https://lol.fandom.com/api.php?')));
  assert.equal(d.matches.length,2);assert.equal(d.matches[0].startsAt,'2026-01-15T08:00:00Z');assert.equal(d.matches[0].status,'completed');assert.equal(d.matches[0].score1,2);
  assert.equal(d.matches[1].status,'scheduled');assert.match(d.coverage,/미확정 1경기 제외/);assert.equal(d.syncSource.providerId,'lp-lck');
  const again=await createCollectors(async()=>Response.json({cargoquery:rows.map(r=>r.title.MatchId==='A_2'?{title:{...r.title,'DateTime UTC':'2026-08-01 12:00:00'}}:r)})).collect({providerId:'lp-lck',teamId:'DRX',year:2026,color:'#123456'});
  assert.equal(again.matches[1].id,d.matches[1].id);
  await assert.rejects(()=>c.collect({providerId:'lp-lck',teamId:'../x',year:2026,color:'#123456'}),/연도·팀·색상/);
  const {validateSchedule}=await import('../server/database.js');validateSchedule(d);
  assert.equal(providerList().some(p=>p.id==='panda-lck'),false);
});
test('API-Sports: KBO and searched leagues need the server key, use fixed hosts and keep stable game IDs',async()=>{
  const previous=process.env.API_SPORTS_KEY;
  try{
    delete process.env.API_SPORTS_KEY;
    const none=createCollectors(()=>{throw new Error('Unexpected network request');});
    await assert.rejects(none.teams('as-kbo',2026),/연결되지 않았습니다/);
    await assert.rejects(none.search('KBO'),/연결되지 않았습니다/);
    process.env.API_SPORTS_KEY='test-key';
    const calls=[];
    const c=createCollectors(async(url,options)=>{
      calls.push({url,key:options.headers['x-apisports-key']});const u=new URL(url);
      if(u.pathname==='/teams')return Response.json({errors:[],response:[{id:1,name:'LG Twins'},{id:2,name:'Hanwha Eagles'}]});
      if(u.pathname==='/games')return Response.json({errors:[],response:[
        {id:900,timestamp:1774674000,week:'Regular Season',status:{short:'FT',long:'Finished'},teams:{home:{id:1,name:'LG Twins'},away:{id:2,name:'Hanwha Eagles'}},scores:{home:{total:5},away:{total:3}}},
        {id:901,timestamp:1774760400,status:{short:'POST',long:'Postponed'},teams:{home:{id:2,name:'Hanwha Eagles'},away:{id:1,name:'LG Twins'}},scores:{home:{total:null},away:{total:null}}}]});
      if(u.pathname==='/leagues')return Response.json({errors:[],response:u.hostname.startsWith('v1.baseball')?[{id:5,name:'KBO',type:'League',country:{name:'South-Korea'}}]:[]});
      throw new Error('unexpected '+url);
    });
    const teams=await c.teams('as-kbo',2026);
    assert.deepEqual(teams.map(t=>t.name).sort(),['LG 트윈스','한화 이글스'].sort());
    const d=await c.collect({providerId:'as-kbo',teamId:'1',year:2026,color:'#123456'});
    assert.equal(d.matches.length,2);assert.equal(d.matches[0].id,'as-baseball-900');
    assert.equal(d.matches[0].team1,'2');assert.equal(d.matches[0].score1,3);assert.equal(d.matches[0].score2,5);assert.equal(d.matches[0].status,'completed');
    const {validateSchedule}=await import('../server/database.js');validateSchedule(d);
    assert.equal(d.matches[1].status,'postponed');assert.equal(d.syncSource.providerId,'as-kbo');assert.equal(d.sourceName,'API-Sports (api-sports.io)');
    const found=await c.search('한국프로야구');
    assert.equal(found[0].id,'as:baseball:5');assert.equal(found[0].sport,'baseball');
    await assert.rejects(c.search('../../x'),/영문 대회 이름/);
    await assert.rejects(c.teams('as:evil:5',2026),/지원하지 않는/);
    await assert.rejects(c.teams('as:baseball:abc',2026),/지원하지 않는/);
    assert.ok(calls.every(x=>x.key==='test-key'&&/^https:\/\/v[13]\.[a-z]+\.api-sports\.io\//.test(x.url)||!x.key&&/^https:\/\/www\.thesportsdb\.com\/api\/v1\/json\/123\//.test(x.url)));
    process.env.API_SPORTS_KEY='plan-key';
    const limited=createCollectors(async()=>Response.json({errors:{plan:'Free plans do not have access to this season, try from 2022 to 2024.'},response:[]}));
    await assert.rejects(limited.teams('as-kbo',2026),/요금제/);
  }finally{if(previous===undefined)delete process.env.API_SPORTS_KEY;else process.env.API_SPORTS_KEY=previous;}
});
test('API-Sports results come from the shared DB cache first and are stored after the first lookup',async()=>{
  const previous=process.env.API_SPORTS_KEY;
  try{
    delete process.env.API_SPORTS_KEY;
    const store=new Map([['baseball/teams?league=5&season=2026',[{id:7,name:'Kia Tigers'}]]]),puts=[];
    const shared={async get(key){return store.get(key)||null;},async put(key,payload){puts.push(key);store.set(key,payload);}};
    const cached=createCollectors(()=>{throw new Error('Unexpected network request');},{shared});
    assert.deepEqual((await cached.teams('as-kbo',2026)).map(t=>t.name),['KIA 타이거즈']);
    process.env.API_SPORTS_KEY='test-key';let calls=0;
    const c=createCollectors(async()=>{calls++;return Response.json({errors:[],response:[{id:8,name:'LG Twins'}]});},{shared});
    await c.teams('as-kbo',2025);
    assert.equal(calls,1);assert.deepEqual(puts,['baseball/teams?league=5&season=2025']);
    const other=createCollectors(()=>{throw new Error('Unexpected network request');},{shared});
    assert.equal((await other.teams('as-kbo',2025))[0].name,'LG 트윈스');
  }finally{if(previous===undefined)delete process.env.API_SPORTS_KEY;else process.env.API_SPORTS_KEY=previous;}
});
test('API-Sports team list drops all-star teams and maps KT Wiz Suwon',async()=>{
  const previous=process.env.API_SPORTS_KEY;process.env.API_SPORTS_KEY='test-key';
  try{
    const c=createCollectors(async()=>Response.json({errors:[],response:[{id:1,name:'KT Wiz Suwon'},{id:2,name:'Dream'},{id:3,name:'Nanum'},{id:4,name:'LG Twins'}]}));
    assert.deepEqual((await c.teams('as-kbo',2024)).map(t=>t.name),['KT 위즈','LG 트윈스']);
  }finally{if(previous===undefined)delete process.env.API_SPORTS_KEY;else process.env.API_SPORTS_KEY=previous;}
});

test('TheSportsDB free provider: two weeks from today, team filter, stated scope, fixed host, no API key sent',async()=>{
  const calls=[],today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const day=(d,i)=>new Date(Date.parse(today+'T00:00:00Z')+i*86400000).toISOString().slice(0,10);
  const fetchImpl=async(url,opts)=>{calls.push({url:String(url),key:opts?.headers?.['x-apisports-key']});const u=new URL(url),path=u.pathname.split('/').pop();
    if(path==='lookupleague.php')return Response.json({leagues:[{idLeague:'5124',strLeague:'Korean Basketball League',strSport:'Basketball'}]});
    if(path==='search_all_teams.php')return Response.json({teams:[{idTeam:'144530',strTeam:'Changwon LG Sakers',idLeague:'5124'},{idTeam:'144536',strTeam:'Ulsan Hyundai Mobis Phoebus',idLeague:'5124'},{idTeam:'1',strTeam:'Other',idLeague:'999'}]});
    if(path==='eventsday.php'){const d=u.searchParams.get('d');
      if(d===day(0,0))return Response.json({events:[{idEvent:'11',idHomeTeam:'144530',idAwayTeam:'144536',strHomeTeam:'Changwon LG Sakers',strAwayTeam:'Ulsan Hyundai Mobis Phoebus',strTimestamp:d+'T10:00:00',strStatus:'FT',intHomeScore:'80',intAwayScore:'75'},{idEvent:'12',idHomeTeam:'5',idAwayTeam:'6'},{idEvent:'13',idHomeTeam:'7',idAwayTeam:'8'}]});
      if(d===day(0,3))return Response.json({events:[{idEvent:'14',idHomeTeam:'144536',idAwayTeam:'144530',strTimestamp:d+'T05:00:00',strStatus:'NS'}]});
      if(d===day(0,20))throw new Error('outside two weeks');
      return Response.json({events:null});}
    throw new Error('unexpected '+url);};
  const c=createCollectors(fetchImpl,{tsdbGapMs:0});
  assert.deepEqual((await c.teams('ts:5124',2026)).map(t=>t.id).sort(),['144530','144536']);
  const d=await c.collect({providerId:'ts:5124',teamId:'144530',year:2026,color:'#ff5a36'});
  assert.equal(d.matches.length,2);assert.equal(d.matches[0].id,'ts-11');assert.equal(d.matches[0].status,'completed');assert.equal(d.matches[0].score1,80);
  assert.equal(d.matches[0].startsAt,new Date(day(0,0)+'T10:00:00Z').toISOString());
  assert.match(d.coverage,/2주 동안 2경기\(무료 범위\)/);assert.match(d.coverage,/찬 1일은 다른 경기가 빠졌을 수 있음/);assert.match(d.timeNote,/14일/);
  assert.equal(calls.filter(x=>x.url.includes('eventsday.php')).length,14);
  assert.ok(calls.every(x=>!x.key&&/^https:\/\/www\.thesportsdb\.com\/api\/v1\/json\/123\//.test(x.url)));
  checkSchedule(d);
  await assert.rejects(c.collect({providerId:'ts:5124',teamId:'abc',year:2026,color:'#ff5a36'}),/팀·색상/);
  await assert.rejects(c.teams('ts:12a',2026),/지원하지 않는 대회/);
});
test('competition search explains why it cannot fetch: unsupported sport, not found, free season range',async()=>{
  const previous=process.env.API_SPORTS_KEY;process.env.API_SPORTS_KEY='test-key';
  try{
    const none=createCollectors(async()=>Response.json({errors:[],response:[]}),{tsdbGapMs:0});
    await assert.rejects(none.search('KLPGA'),/골프은\(는\) 무료 API로 일정을 받을 수 있는 종목이 아니어서/);
    await assert.rejects(none.search('발로란트'),/LoL 외 e스포츠/);
    await assert.rejects(none.search('Zzz League'),/무료 API에서 찾지 못했습니다.*받을 수 있는 종목/);
    const plan=createCollectors(async()=>Response.json({errors:{plan:'Free plans do not have access to this season'},response:[]}));
    await assert.rejects(plan.teams('as-kbo',2026),/무료 API 범위를 넘었습니다: 무료 요금제는 2024년 시즌까지만/);
  }finally{if(previous===undefined)delete process.env.API_SPORTS_KEY;else process.env.API_SPORTS_KEY=previous;}
});
test('Selectable list: LoL events from Leaguepedia, ESPN leagues of many sports, two-week leagues with season availability',async()=>{
  const list=providerList();
  for(const id of ['lp-lck','lp-msi','lp-worlds','espn-nba','espn-nhl','espn-nfl','espn-worldcup','mlb'])assert.ok(list.some(p=>p.id===id),id);
  // Two-week leagues appear only in season; off-season ones are left out of the list entirely.
  for(const p of providerListAll().filter(p=>p.scope==='twoWeeks'))assert.equal(list.some(q=>q.id===p.id),p.available,p.id);
  assert.ok(list.every(p=>p.available===true));
  assert.ok(!list.some(p=>p.id==='as-kbo'||p.id==='riot-worlds'||p.id==='panda-lck'),'hidden providers stay out of the add list');
  for(const p of list){assert.equal(typeof p.available,'boolean');assert.ok(p.range);assert.ok(!('lp' in p));if(!p.available)assert.match(p.availability,/비시즌/);}
  // MSI: same Leaguepedia collector, LCK teams keep their fixed IDs, other teams get stable hashed IDs
  const urls=[];
  const rows=[{MatchId:'M1',Team1:'Gen.G',Team2:"Anyone's Legend",'DateTime UTC':'2026-06-28 09:00:00',OverviewPage:'2026 Mid-Season Invitational',Tab:'Round 1',Team1Score:'3',Team2Score:'1',Winner:'1',BestOf:'5'},
    {MatchId:'M2',Team1:'T1',Team2:'TBD','DateTime UTC':'2026-07-12 09:00:00',OverviewPage:'2026 Mid-Season Invitational',Tab:'Finals',Team1Score:'',Team2Score:'',Winner:'',BestOf:'5'}];
  const c=createCollectors(async url=>{urls.push(url);return Response.json({cargoquery:rows.map(title=>({title}))});},{lpRetryMs:0});
  const teams=await c.teams('lp-msi',2026);
  assert.deepEqual(teams.map(t=>t.id).slice(0,2),['T1','GEN']);
  const al=teams.find(t=>t.name==="Anyone's Legend");assert.match(al.id,/^x[0-9a-f]{10}$/);
  const d=await c.collect({providerId:'lp-msi',teamId:al.id,year:2026,color:'#123456'});
  assert.equal(d.matches.length,1);assert.equal(d.matches[0].stage,'Round 1');assert.equal(d.title,'2026 MSI');assert.equal(d.matches[0].score1,3);
  assert.match(d.sourceUrl,/^https:\/\/lol\.fandom\.com\/wiki\/2026_Mid-Season_Invitational$/);
  assert.ok(urls.every(u=>u.startsWith('https://lol.fandom.com/api.php?')));
  assert.equal(urls.length,2,'teams and collect reuse the rows and the short-name lookup fetched once');
  assert.ok(urls.some(u=>new URL(u).searchParams.get('tables')==='Teams'));
  assert.equal(d.defaultTeamLabel,'AL','no Leaguepedia short name in the mock → initials');
});
test('ESPN NBA splits a 1000+ game year into months and keeps the sport format',async()=>{
  const urls=[];
  const ev=(id,date)=>({id,date,competitions:[{competitors:[{team:{id:'1',displayName:'Boston Celtics',abbreviation:'BOS'},score:'100'},{team:{id:'2',displayName:'Miami Heat',abbreviation:'MIA'},score:'90'}],status:{type:{completed:true}}}]});
  const c=createCollectors(async url=>{urls.push(url);const u=new URL(url);
    if(u.pathname.endsWith('/teams'))return Response.json({sports:[{leagues:[{teams:[{team:{id:'1',displayName:'Boston Celtics',abbreviation:'BOS'}},{team:{id:'2',displayName:'Miami Heat',abbreviation:'MIA'}}]}]}]});
    const dates=u.searchParams.get('dates');
    if(dates==='2026')return Response.json({events:Array.from({length:1000},(_,i)=>ev('y'+i,'2026-01-01T00:00Z'))});
    return Response.json({events:dates==='202601'?[ev('a1','2026-01-03T00:30Z'),ev('a1','2026-01-03T00:30Z')]:dates==='202611'?[ev('n1','2026-11-02T00:00Z')]:[]});});
  const d=await c.collect({providerId:'espn-nba',teamId:'1',year:2026,color:'#123456'});
  assert.equal(d.matches.length,2);assert.equal(d.matches[0].format,'48분');
  assert.ok(urls.some(u=>u.includes('/basketball/nba/scoreboard')&&u.includes('dates=202612')));
  assert.ok(urls.every(u=>u.startsWith('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/')));
});
