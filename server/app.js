import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { validDate, validateSchedule, importSchedule } from './database.js';
import {providerList,createCollectors} from './providers.js';
import {createAuth} from './auth.js';

const publicDir = new URL('../public/', import.meta.url);
const files = {'/':['index.html','text/html'], '/app.js':['app.js','text/javascript'], '/styles.css':['styles.css','text/css'], '/favicon.svg':['favicon.svg','image/svg+xml']};
files['/fonts/ChosunGu.TTF']=['fonts/ChosunGu.TTF','font/ttf'];
files['/cache.js']=['cache.js','text/javascript'];
files['/signup']=['account.html','text/html'];
files['/login']=['account.html','text/html'];
files['/account-page.js']=['account-page.js','text/javascript'];
const hash = value => createHash('sha256').update(value).digest('hex');
const failure = (status,message) => Object.assign(new Error(message),{status});

async function body(req,limit=4096) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw failure(415,'JSON 형식으로 요청해 주세요.');
  const chunks=[];let size=0;
  for await (const chunk of req) { size+=chunk.length;if(size>limit)throw failure(413,'입력 내용이 너무 깁니다.');chunks.push(chunk); }
  const text=Buffer.concat(chunks).toString('utf8');
  try { const obj = JSON.parse(text); if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error(); return obj; }
  catch { throw failure(400,'JSON 입력을 확인해 주세요.'); }
}

export function createApp(db, options = {}) {
  const collectors=options.collectors||createCollectors();
  const collecting=new Set();
  const origin = options.origin ?? process.env.APP_ORIGIN ?? 'http://localhost:3000';
  const secure = options.secure ?? process.env.COOKIE_SECURE === 'true';
  const auth=createAuth(db,{secure});
  let cleanupAt = 0;
  const rates = new Map();
  return createServer(async (req,res) => {
    const send = (status,data) => { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(data)); };
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const url = new URL(req.url,'http://localhost');
      if (req.method==='GET' && files[url.pathname]) {
        const [name,type] = files[url.pathname];
        res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});
        return res.end(await readFile(new URL(name,publicDir)));
      }
      if (!url.pathname.startsWith('/api/')) throw failure(404,'페이지를 찾을 수 없습니다.');
      if (req.headers['sec-fetch-site']==='cross-site') throw failure(403,'다른 사이트에서의 요청은 허용하지 않습니다.');
      const now = Date.now();
      if (now > cleanupAt) {
        db.prepare("DELETE FROM datasets WHERE owner!='' AND owner IN (SELECT id FROM sessions WHERE expires<?)").run(now);
        db.prepare('DELETE FROM sessions WHERE expires<?').run(now);
        db.prepare('DELETE FROM auth_sessions WHERE expires<?').run(now);
        for (const [k,v] of rates) if (v.until < now) rates.delete(k);
        cleanupAt = now+60000;
      }
      const ip = req.socket.remoteAddress;
      let rate = rates.get(ip);
      if (!rate || rate.until<now) { rate={count:0,until:now+60000}; rates.set(ip,rate); }
      if (++rate.count>240) throw failure(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
      const mutation = ['POST','PATCH','DELETE'].includes(req.method);
      if (mutation && req.headers.origin !== origin) throw failure(403,'요청 출처를 확인할 수 없습니다.');
      let raw = /(?:^|;\s*)lck_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
      const account=auth.resolve(raw,now);
      let session=account?.session||(raw&&db.prepare('SELECT id FROM sessions WHERE id=? AND expires>? AND id NOT IN (SELECT storage_id FROM users)').get(hash(raw),now));
      if (!session) {
        if (mutation) throw failure(401,'세션이 만료됐습니다. 페이지를 새로고침해 주세요.');
        raw = randomBytes(32).toString('hex');
        session = {id:hash(raw)};
        db.prepare('INSERT INTO sessions VALUES(?,?)').run(session.id,now+30*86400000);
        res.setHeader('Set-Cookie',`lck_session=${raw}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure?'; Secure':''}`);
      }
      if(url.pathname==='/api/auth/me'&&req.method==='GET')return send(200,{user:account?.user||null});
      if(['/api/auth/register','/api/auth/login'].includes(url.pathname)&&req.method==='POST'){
        if(account)throw failure(409,'이미 로그인되어 있습니다.');
        const user=await auth.submit(url.pathname.endsWith('register')?'register':'login',await body(req),session,ip,res);
        return send(200,{user});
      }
      if(url.pathname==='/api/auth/logout'&&req.method==='POST'){auth.logout(raw,res);return send(200,{loggedOut:true});}
      if(mutation&&!account)throw failure(401,'로그인 후 경기 추가·갱신·메모 수정을 이용해 주세요.');
      function savePersonal(input){
        // The bundled T1 schedule already exists. Reuse it rather than create a second badge.
        if(input.id==='local-lck-2026-T1'&&db.prepare("SELECT id FROM datasets WHERE id='lck-2026' AND owner=''").get()){
          const removed=db.prepare("DELETE FROM hidden_datasets WHERE session_id=? AND dataset_id='lck-2026'").run(session.id).changes;
          return {id:'lck-2026',count:db.prepare("SELECT count(*) n FROM matches WHERE dataset_id='lck-2026'").get().n,reused:!removed};
        }
        const d=structuredClone(input),originalId=d.id;
        d.id='u-'+hash(session.id+':'+originalId).slice(0,40);
        if(!db.prepare('SELECT id FROM datasets WHERE id=?').get(d.id) && db.prepare('SELECT count(*) n FROM datasets WHERE owner=?').get(session.id).n>=10)throw failure(400,'개인 달력은 최대 10개까지 등록할 수 있습니다.');
        db.exec('BEGIN IMMEDIATE');
        try{
          importSchedule(db,d,{transaction:false});
          const meta=JSON.parse(db.prepare('SELECT metadata FROM datasets WHERE id=?').get(d.id).metadata);
          Object.assign(meta,{originalId,personal:true,enabled:true});
          db.prepare('UPDATE datasets SET owner=?,metadata=? WHERE id=?').run(session.id,JSON.stringify(meta),d.id);
          db.exec('COMMIT');return {id:d.id,count:d.matches.length};
        }catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(url.pathname==='/api/providers'&&req.method==='GET')return send(200,{providers:providerList()});
      if(url.pathname==='/api/providers/teams'&&req.method==='GET'){
        const year=Number(url.searchParams.get('year'));if(!Number.isInteger(year)||year<2020||year>2035)throw failure(400,'연도는 2020~2035 사이로 선택해 주세요.');
        return send(200,{teams:await collectors.teams(url.searchParams.get('provider'),year)});
      }
      if(url.pathname==='/api/collect'&&req.method==='POST'){
        if(collecting.has(session.id))throw failure(429,'이미 일정을 수집하고 있습니다. 잠시 기다려 주세요.');
        const input=await body(req);if(input.teamId==='ALL')throw failure(400,'ALL은 상단에서 등록한 팀의 경기를 모아 보는 기능입니다. 추가할 팀을 선택해 주세요.');collecting.add(session.id);
        try{return send(201,savePersonal(await (options.collectors||createCollectors()).collect(input)));}finally{collecting.delete(session.id);}
      }
      if(url.pathname==='/api/datasets' && req.method==='POST') {
        const input=await body(req,524288);
        let d;
        try {d=validateSchedule(input);}catch(e){throw failure(400,e.message);}
        // Only allow known fields; client metadata cannot assign ownership or activate another user's dataset.
        const allowed=['version','id','title','subtitle','sport','season','isDemo','defaultTeam','displayColor','coverage','verifiedAt','sourceName','sourceUrl','crossCheckUrl','sources','timeNote','teams','matches'];
        d=Object.fromEntries(Object.entries(d).filter(([k])=>allowed.includes(k)));
        return send(201,savePersonal(d));
      }
      const datasets=db.prepare("SELECT metadata FROM datasets WHERE owner='' OR owner=? ORDER BY id").all(session.id).map(x=>JSON.parse(x.metadata)).filter(x=>x.enabled&&!db.prepare('SELECT 1 FROM hidden_datasets WHERE session_id=? AND dataset_id=?').get(session.id,x.id));
      if(req.method==='GET' && url.pathname==='/api/datasets')return send(200,{datasets});
      if(req.method==='GET'&&url.pathname==='/api/all'){
        const registered=datasets.filter(d=>d.defaultTeam),teams=[],matches=[],seen=new Set();
        for(const d of registered){
          teams.push(...db.prepare('SELECT * FROM teams WHERE dataset_id=?').all(d.id).map(t=>({...t,id:d.id+'--'+t.id})));
          const rows=db.prepare(`SELECT m.*, CASE WHEN f.match_id IS NULL THEN 0 ELSE 1 END AS saved,COALESCE(f.note,'') AS note FROM matches m LEFT JOIN favorites f ON f.match_id=m.id AND f.dataset_id=m.dataset_id AND f.session_id=? WHERE m.dataset_id=? AND (m.team1=? OR m.team2=?) ORDER BY m.starts_at,m.id`).all(session.id,d.id,d.defaultTeam,d.defaultTeam);
          for(const m of rows){const key=d.sourceName+':'+m.id;if(seen.has(key))continue;seen.add(key);matches.push({...m,original_id:m.id,id:d.id+'--'+m.id,team1:d.id+'--'+m.team1,team2:d.id+'--'+m.team2,displayColor:d.displayColor||'#fa583b',sourceTitle:d.title,sourceTimeNote:d.timeNote});}
        }
        matches.sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
        return send(200,{matches,meta:{title:'등록한 팀 전체',subtitle:registered.map(d=>d.defaultTeamLabel||d.defaultTeam).join(' · '),defaultTeamLabel:'ALL',teams,coverage:`현재 등록한 ${registered.length}개 팀 달력 · ${matches.length}경기`,timeNote:'현재 등록된 팀의 저장된 경기만 모아 보여줍니다. 삭제한 팀의 일정은 포함하지 않습니다.',verifiedAt:new Date().toISOString().slice(0,10),isDemo:false,sources:registered.map(d=>({name:d.title+' · '+d.sourceName,url:d.sourceUrl}))}});
      }
      const dataset=url.searchParams.get('dataset') || datasets[0]?.id;
      const metadata=datasets.find(x=>x.id===dataset);
      if(!metadata)throw failure(404,'활성 데이터셋이 없습니다. 데이터 파일을 확인해 주세요.');
      if(url.pathname==='/api/datasets'&&req.method==='DELETE'){
        if(!metadata.personal){db.exec('BEGIN IMMEDIATE');try{db.prepare('INSERT INTO hidden_datasets VALUES(?,?) ON CONFLICT DO NOTHING').run(session.id,dataset);db.prepare('DELETE FROM favorites WHERE session_id=? AND dataset_id=?').run(session.id,dataset);db.exec('COMMIT');return send(200,{deleted:true});}catch(e){db.exec('ROLLBACK');throw e;}}
        const result=db.prepare('DELETE FROM datasets WHERE id=? AND owner=?').run(dataset,session.id);
        if(!result.changes)throw failure(403,'기본 제공 달력은 삭제할 수 없습니다.');return send(200,{deleted:true});
      }
      const select = `SELECT m.*, CASE WHEN f.match_id IS NULL THEN 0 ELSE 1 END AS saved, COALESCE(f.note,'') AS note FROM matches m LEFT JOIN favorites f ON f.match_id=m.id AND f.dataset_id=m.dataset_id AND f.session_id=?`;
      if (req.method==='GET' && url.pathname==='/api/meta') {
        return send(200,{...metadata,teams:db.prepare('SELECT * FROM teams WHERE dataset_id=? ORDER BY id').all(dataset),total:db.prepare('SELECT count(*) AS n FROM matches WHERE dataset_id=?').get(dataset).n,dates:db.prepare('SELECT DISTINCT date FROM matches WHERE dataset_id=? ORDER BY date').all(dataset).map(x=>x.date)});
      }
      if (req.method==='GET' && url.pathname==='/api/matches') {
        const p = url.searchParams;
        for (const key of p.keys()) if (!['dataset','team','date','q','saved','status'].includes(key) || p.getAll(key).length>1) throw failure(400,'지원하지 않는 검색 조건입니다.');
        const where=['m.dataset_id=?'],params=[session.id,dataset];
        if (p.has('team')) {
          if (!db.prepare('SELECT id FROM teams WHERE dataset_id=? AND id=?').get(dataset,p.get('team'))) throw failure(400,'팀을 확인해 주세요.');
          where.push('(m.team1=? OR m.team2=?)'); params.push(p.get('team'),p.get('team'));
        }
        if (p.has('date')) { if (!validDate(p.get('date'))) throw failure(400,'유효한 날짜를 선택해 주세요.'); where.push('m.date=?'); params.push(p.get('date')); }
        if (p.has('q')) {
          const q=p.get('q').trim(); if (q.length>50) throw failure(400,'검색어는 50자 이내로 입력해 주세요.');
          where.push(`(instr(lower(m.team1||' '||m.team2),lower(?))>0 OR m.team1 IN (SELECT id FROM teams WHERE dataset_id=? AND instr(lower(name),lower(?))>0) OR m.team2 IN (SELECT id FROM teams WHERE dataset_id=? AND instr(lower(name),lower(?))>0))`); params.push(q,dataset,q,dataset,q);
        }
        if (p.has('saved')) { if(p.get('saved')!=='1') throw failure(400,'관심 경기 조건이 올바르지 않습니다.'); where.push('f.match_id IS NOT NULL'); }
        if(p.has('status')) {
          if (!['upcoming','finished'].includes(p.get('status'))) throw failure(400,'경기 상태를 확인해 주세요.');
          where.push(p.get('status')==='finished'?"m.status='completed'":"m.status='scheduled' AND m.starts_at>?");
          if(p.get('status')==='upcoming')params.push(new Date().toISOString());
        }
        return send(200,{matches:db.prepare(select+(where.length?' WHERE '+where.join(' AND '):'')+' ORDER BY m.starts_at,m.id').all(...params)});
      }
      const route = /^\/api\/(matches|favorites)\/([a-zA-Z0-9-]{1,60})$/.exec(url.pathname);
      if (route) {
        const [,resource,id]=route;
        const match = db.prepare('SELECT id FROM matches WHERE dataset_id=? AND id=?').get(dataset,id);
        if(!match)throw failure(404,'경기를 찾을 수 없습니다.');
        if(resource==='matches' && req.method==='GET')return send(200,db.prepare(select+' WHERE m.dataset_id=? AND m.id=?').get(session.id,dataset,id));
        if(resource==='favorites' && req.method==='POST') {
          db.prepare('INSERT INTO favorites(session_id,dataset_id,match_id) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(session.id,dataset,id);
          return send(200,{saved:true});
        }
        if(resource==='favorites' && req.method==='PATCH') {
          const data=await body(req);
          if(typeof data.note!=='string' || data.note.length>300 || Object.keys(data).some(x=>x!=='note'))throw failure(400,'메모는 300자 이내의 글자로 입력해 주세요.');
          const result=db.prepare('UPDATE favorites SET note=? WHERE session_id=? AND dataset_id=? AND match_id=?').run(data.note.trim(),session.id,dataset,id);
          if(!result.changes)throw failure(404,'먼저 관심 경기로 저장해 주세요.');
          return send(200,{updated:true});
        }
        if(resource==='favorites' && req.method==='DELETE') {
          db.prepare('DELETE FROM favorites WHERE session_id=? AND dataset_id=? AND match_id=?').run(session.id,dataset,id);
          return send(200,{saved:false});
        }
      }
      throw failure(404,'요청한 API를 찾을 수 없습니다.');
    } catch(e) {
      if(!e.status)console.error('Server error:',e.message);
      if(!res.headersSent)send(e.status || 500,{error:e.status?e.message:'서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'});
      else res.end();
    }
  });
}
