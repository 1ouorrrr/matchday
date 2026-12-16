import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createSupabase,fail} from './supabase-client.js';
import {createSupabaseAuth} from './supabase-auth.js';
import {createSupabaseStore} from './supabase-store.js';
import {validDate,validateSchedule} from './schedule.js';
import {providerList,createCollectors} from './providers.js';
import {createSharedCache} from './shared-cache.js';

const files={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/styles.css':['styles.css','text/css'],'/favicon.svg':['favicon.svg','image/svg+xml'],'/fonts/ChosunGu.TTF':['fonts/ChosunGu.TTF','font/ttf'],'/fonts/KBLJump_R.woff':['fonts/KBLJump_R.woff','font/woff'],'/fonts/KBLJump_B.woff':['fonts/KBLJump_B.woff','font/woff'],'/cache.js':['cache.js','text/javascript'],'/signup':['account.html','text/html'],'/login':['account.html','text/html'],'/account-page.js':['account-page.js','text/javascript']};
async function body(req,limit=4096){
  if(!req.headers['content-type']?.startsWith('application/json'))throw fail(415,'JSON 형식으로 요청해 주세요.');
  if(req.body!==undefined){
    let value=req.body;
    try{if(Buffer.isBuffer(value)||typeof value==='string')value=JSON.parse(value.toString());}catch{throw fail(400,'JSON 입력을 확인해 주세요.');}
    if(!value||Array.isArray(value)||typeof value!=='object')throw fail(400,'JSON 입력을 확인해 주세요.');
    if(Buffer.byteLength(JSON.stringify(value))>limit)throw fail(413,'입력 내용이 너무 깁니다.');return value;
  }
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw fail(413,'입력 내용이 너무 깁니다.');chunks.push(chunk);}
  try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||Array.isArray(value)||typeof value!=='object')throw Error();return value;}catch{throw fail(400,'JSON 입력을 확인해 주세요.');}
}
export function createSupabaseApp(options={}){
  const client=options.client||createSupabase();
  const origin=options.origin??process.env.APP_ORIGIN??'http://localhost:3000';
  // HTTPS 주소이거나 Vercel에서 실행되면 COOKIE_SECURE를 빠뜨려도 Secure 쿠키를 기본으로 쓴다. 명시적 'false'만 끈다.
  const secureDefault=process.env.COOKIE_SECURE==='true'||(process.env.COOKIE_SECURE!=='false'&&(Boolean(process.env.VERCEL)||origin.startsWith('https://')));
  const auth=options.auth||createSupabaseAuth(client,{secure:options.secure??secureDefault});
  const storeFor=options.storeFor||(account=>createSupabaseStore(client,account));
  // Vercel 함수에서는 socket 주소가 프록시일 수 있어 Vercel이 덮어써 주는 x-real-ip/x-forwarded-for를 쓴다.
  const clientIp=req=>process.env.VERCEL?(String(req.headers['x-real-ip']||req.headers['x-forwarded-for']||'').split(',')[0].trim()||'unknown'):req.socket.remoteAddress;
  const collectors=options.collectors||createCollectors(fetch,{shared:createSharedCache(client)}),collecting=new Set(),rates=new Map();
  return createServer(async(req,res)=>{
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try{
      const url=new URL(req.url,'http://localhost');
      if(req.method==='GET'&&files[url.pathname]){
        const [file,type]=files[url.pathname];res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-cache'});return res.end(await readFile(new URL('../public/'+file,import.meta.url)));
      }
      if(!url.pathname.startsWith('/api/'))throw fail(404,'페이지를 찾을 수 없습니다.');
      if(req.headers['sec-fetch-site']==='cross-site')throw fail(403,'다른 사이트에서의 요청은 허용하지 않습니다.');
      const mutation=['POST','PATCH','DELETE'].includes(req.method);
      if(mutation&&req.headers.origin!==origin)throw fail(403,'요청 출처를 확인할 수 없습니다.');
      const now=Date.now();for(const[k,v]of rates)if(v.until<now)rates.delete(k);
      const bucketKey=clientIp(req)+(url.pathname.startsWith('/api/auth/')&&mutation?':auth':':api');
      const limit=bucketKey.endsWith(':auth')?15:240,period=limit===15?900000:60000;
      const bucket=rates.get(bucketKey)||{count:0,until:now+period};rates.set(bucketKey,bucket);
      if(++bucket.count>limit)throw fail(429,'요청이 많습니다. 잠시 후 다시 시도해 주세요.');
      const account=await auth.resolve(req,res);
      if(url.pathname==='/api/auth/me'&&req.method==='GET')return send(200,{user:account?.user||null});
      if(['/api/auth/register','/api/auth/login'].includes(url.pathname)&&req.method==='POST'){
        if(account)throw fail(409,'이미 로그인되어 있습니다.');
        return send(200,await auth.submit(url.pathname.endsWith('register')?'register':'login',await body(req),res));
      }
      if(url.pathname==='/api/auth/logout'&&req.method==='POST'){await auth.logout(account,res);return send(200,{loggedOut:true});}
      if(mutation&&!account)throw fail(401,'로그인 후 경기 추가·갱신·메모 수정을 이용해 주세요.');
      const store=storeFor(account);
      if(url.pathname==='/api/providers'&&req.method==='GET')return send(200,{providers:providerList()});
      // 무료 키의 하루 요청 한도를 지키려고 외부 대회 검색·API-Sports 팀 조회는 로그인한 사용자만 쓴다.
      if(url.pathname==='/api/providers/search'&&req.method==='GET'){
        if(!account)throw fail(401,'로그인 후 대회를 찾아 주세요.');
        // 계정별 대회 검색 한도(검색 1번 = 외부 요청 최대 7번): 10분에 10번.
        const now=Date.now(),k='search:'+account.id,b=rates.get(k)||{count:0,until:now+600000};rates.set(k,b);
        if(++b.count>10)throw fail(429,'대회 검색을 너무 자주 했습니다. 10분 뒤에 다시 시도해 주세요.');
        return send(200,{providers:await collectors.search(url.searchParams.get('q'))});
      }
      if(url.pathname==='/api/providers/teams'&&req.method==='GET'&&!account&&/^(as|ts)[:-]/.test(url.searchParams.get('provider')||''))throw fail(401,'로그인 후 팀 목록을 불러와 주세요.');
      if(url.pathname==='/api/providers/teams'&&req.method==='GET'){
        const year=Number(url.searchParams.get('year'));if(!Number.isInteger(year)||year<2020||year>2035)throw fail(400,'연도는 2020~2035 사이로 선택해 주세요.');
        return send(200,{teams:await collectors.teams(url.searchParams.get('provider'),year)});
      }
      if(url.pathname==='/api/collect'&&req.method==='POST'){
        if(collecting.has(account.id))throw fail(429,'이미 일정을 수집하고 있습니다.');
        const input=await body(req);if(input.teamId==='ALL')throw fail(400,'추가할 팀을 선택해 주세요.');
        collecting.add(account.id);
        try{return send(201,await store.save(await collectors.collect(input)));}finally{collecting.delete(account.id);}
      }
      if(url.pathname==='/api/datasets'&&req.method==='POST'){
        let data;try{data=validateSchedule(await body(req,524288));}catch(e){throw fail(e.status||400,e.message);}
        const allowed=['version','id','title','subtitle','sport','season','isDemo','defaultTeam','displayColor','coverage','verifiedAt','sourceName','sourceUrl','crossCheckUrl','sources','timeNote','teams','matches'];
        return send(201,await store.save(Object.fromEntries(Object.entries(data).filter(([k])=>allowed.includes(k)))));
      }
      const datasets=await store.datasets();
      if(url.pathname==='/api/datasets'&&req.method==='GET')return send(200,{datasets});
      if(url.pathname==='/api/all'&&req.method==='GET'){
        const registered=datasets.filter(d=>d.defaultTeam),teams=[],matches=[],seen=new Set();
        for(const d of registered){
          teams.push(...(await store.teams(d.id)).map(t=>({...t,id:d.id+'--'+t.id})));
          for(const m of await store.matches(d.id)){
            if(m.team1!==d.defaultTeam&&m.team2!==d.defaultTeam)continue;
            const key=d.sourceName+':'+m.id;if(seen.has(key))continue;seen.add(key);
            matches.push({...m,original_id:m.id,id:d.id+'--'+m.id,team1:d.id+'--'+m.team1,team2:d.id+'--'+m.team2,displayColor:d.displayColor||'#fa583b',sourceTitle:d.title,sourceTimeNote:d.timeNote});
          }
        }
        matches.sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
        return send(200,{matches,meta:{title:'등록한 팀 전체',subtitle:registered.map(d=>d.defaultTeamLabel||d.defaultTeam).join(' · '),defaultTeamLabel:'ALL',teams,coverage:`현재 등록한 ${registered.length}개 팀 달력 · ${matches.length}경기`,timeNote:'현재 등록된 팀의 저장된 경기만 모아 보여줍니다.',verifiedAt:new Date().toISOString().slice(0,10),isDemo:false,sources:registered.map(d=>({name:d.title+' · '+d.sourceName,url:d.sourceUrl}))}});
      }
      const dataset=url.searchParams.get('dataset')||datasets[0]?.id,metadata=datasets.find(d=>d.id===dataset);
      if(!metadata)throw fail(404,'등록된 달력이 없습니다. 먼저 팀을 추가해 주세요.');
      if(url.pathname==='/api/datasets'&&req.method==='DELETE')return send(200,await store.remove(dataset));
      if(url.pathname==='/api/meta'&&req.method==='GET'){
        const [teams,rows]=await Promise.all([store.teams(dataset),store.matches(dataset)]);
        return send(200,{...metadata,teams,total:rows.length,dates:[...new Set(rows.map(m=>m.date))].sort()});
      }
      if(url.pathname==='/api/matches'&&req.method==='GET'){
        const p=url.searchParams;
        for(const key of p.keys())if(!['dataset','team','date','q','saved','status'].includes(key)||p.getAll(key).length>1)throw fail(400,'지원하지 않는 검색 조건입니다.');
        let rows=await store.matches(dataset);
        if(p.has('team')){if(!(await store.teams(dataset)).some(t=>t.id===p.get('team')))throw fail(400,'팀을 확인해 주세요.');rows=rows.filter(m=>[m.team1,m.team2].includes(p.get('team')));}
        if(p.has('date')){if(!validDate(p.get('date')))throw fail(400,'유효한 날짜를 선택해 주세요.');rows=rows.filter(m=>m.date===p.get('date'));}
        if(p.has('q')){const q=p.get('q').trim().toLowerCase();if(q.length>50)throw fail(400,'검색어는 50자 이내로 입력해 주세요.');const teams=await store.teams(dataset);const ids=new Set(teams.filter(t=>(t.id+' '+t.name).toLowerCase().includes(q)).map(t=>t.id));rows=rows.filter(m=>ids.has(m.team1)||ids.has(m.team2));}
        if(p.has('saved')){if(p.get('saved')!=='1')throw fail(400,'메모 조건이 올바르지 않습니다.');rows=rows.filter(m=>m.saved);}
        if(p.has('status')){if(!['upcoming','finished'].includes(p.get('status')))throw fail(400,'경기 상태를 확인해 주세요.');rows=rows.filter(m=>p.get('status')==='finished'?m.status==='completed':m.status==='scheduled'&&Date.parse(m.starts_at)>Date.now());}
        return send(200,{matches:rows});
      }
      const route=/^\/api\/(matches|favorites)\/([a-zA-Z0-9-]{1,60})$/.exec(url.pathname);
      if(route){
        const [,resource,id]=route;
        if(resource==='matches'&&req.method==='GET'){const match=(await store.matches(dataset)).find(m=>m.id===id);if(!match)throw fail(404,'경기를 찾을 수 없습니다.');return send(200,match);}
        if(resource==='favorites'&&['POST','PATCH','DELETE'].includes(req.method)){
          let note;
          if(req.method==='PATCH'){const data=await body(req);if(typeof data.note!=='string'||data.note.length>300||Object.keys(data).some(k=>k!=='note'))throw fail(400,'메모는 300자 이내의 글자로 입력해 주세요.');note=data.note.trim();}
          if(!(await store.hasMatch(dataset,id)))throw fail(404,'경기를 찾을 수 없습니다.');
          return send(200,await store.note(dataset,id,req.method,note));
        }
      }
      throw fail(404,'요청한 API를 찾을 수 없습니다.');
    }catch(e){
      // Do not log provider bodies, passwords, access tokens or personal memo text.
      if(!e.status)console.error('Request failed:',e.name);
      if(!res.headersSent)send(e.status||500,{error:e.status?e.message:'서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',...(e.code==='continue'?{code:'continue',retryAfter:Math.min(130,Number(e.retryAfter)||3)}:{})});else res.end();
    }
  });
}
