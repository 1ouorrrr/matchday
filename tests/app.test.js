import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDatabase,importSchedule,validateSchedule} from '../server/database.js';
import {createApp} from '../server/app.js';
const seed=JSON.parse(readFileSync(new URL('../data/datasets/lck-2026.json',import.meta.url),'utf8'));
test('data contract: duplicate IDs, wrong dates, missing timezone and unsafe sources rejected',()=>{
  assert.equal(validateSchedule(seed).matches.length,26);
  for(const mutate of [d=>d.matches.push(d.matches[0]),d=>d.matches[0].startsAt='2026-02-30T17:00:00+09:00',d=>d.matches[0].startsAt='2026-04-01T17:00:00',d=>d.matches[0].team2='UNKNOWN',d=>d.sources[0].url='javascript:alert(1)']){
    const d=structuredClone(seed);mutate(d);assert.throws(()=>validateSchedule(d));
  }
});
test('database: generic football import, KST rollover, update, isolation and rejected import rollback',()=>{
  const db=openDatabase(':memory:');
  try{
    const soccer=structuredClone(seed);soccer.id='football-test';soccer.sport='football';soccer.defaultTeam='T1';
    soccer.matches=[{...soccer.matches[0],startsAt:'2027-01-01T23:30:00Z',score1:1,score2:1,format:'90분'}];
    importSchedule(db,soccer);
    assert.equal(db.prepare('SELECT date FROM matches WHERE dataset_id=?').get(soccer.id).date,'2027-01-02');
    assert.equal(db.prepare('SELECT count(*) n FROM matches WHERE dataset_id=?').get(seed.id).n,26);
    soccer.matches[0].score1=3;importSchedule(db,soccer);
    assert.equal(db.prepare('SELECT score1 FROM matches WHERE dataset_id=?').get(soccer.id).score1,3);
    soccer.matches[0].team2='UNKNOWN';assert.throws(()=>importSchedule(db,soccer));
    assert.equal(db.prepare('SELECT score1 FROM matches WHERE dataset_id=?').get('football-test').score1,3);
  }finally{db.close();}
});
test('API: real SQLite CRUD, session permissions, validation and persistence',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'matchday-test-')),file=join(dir,'test.sqlite');
  let db=openDatabase(file);const origin='http://localhost:3000';const server=createApp(db,{origin});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  let cookie='';
  async function request(path,opts={}){const r=await fetch(base+path,{...opts,headers:{Cookie:cookie,Origin:origin,...opts.headers}});return {r,data:await r.json()};}
  try{
    const initial=await request('/api/meta');cookie=initial.r.headers.get('set-cookie').split(';')[0];assert.equal(initial.data.total,26);
    const signup=await request('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'api-test@example.invalid',nickname:'API테스트',password:'test-password-only-2026'})});cookie=signup.r.headers.get('set-cookie').split(';')[0];assert.equal(signup.r.status,200);
    const list=await request('/api/matches?team=T1');assert.equal(list.data.matches.length,26);assert.ok(list.data.matches.every(m=>m.team1==='T1'||m.team2==='T1'));
    assert.equal((await request('/api/matches?date=2026-04-01')).data.matches.length,1);
    assert.equal((await request('/api/matches?q=%EC%A0%A0%EC%A7%80')).data.matches.length,4);
    for(const path of ['/api/matches?date=2026-02-30','/api/matches?team=UNKNOWN','/api/matches?status=bad','/api/matches?q='+('x'.repeat(51))])assert.equal((await request(path)).r.status,400);
    assert.equal((await request('/api/matches?date=2026-12-11')).data.matches.length,0);
    const id=list.data.matches[0].id;
    assert.equal((await request('/api/favorites/'+id,{method:'POST',headers:{Origin:'https://evil.example'}})).r.status,403);
    assert.equal((await request('/api/favorites/'+id,{method:'POST',headers:{Cookie:''}})).r.status,401);
    assert.equal((await request('/api/favorites/'+id,{method:'POST'})).r.status,200);
    assert.equal((await request('/api/favorites/'+id,{method:'POST'})).r.status,200);
    const patch=note=>request('/api/favorites/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({note})});
    assert.equal((await patch('x'.repeat(301))).r.status,400);
    assert.equal((await patch('다시 보기 메모')).r.status,200);
    assert.equal((await request('/api/matches/'+id)).data.note,'다시 보기 메모');
    const another=await request('/api/matches/'+id,{headers:{Cookie:''}});assert.equal(another.data.saved,0);assert.equal(another.data.note,'');
    const persisted=new (await import('node:sqlite')).DatabaseSync(file);assert.equal(persisted.prepare('SELECT note FROM favorites').get().note,'다시 보기 메모');persisted.close();
    const changed=structuredClone(seed);changed.matches[0].startsAt='2026-04-01T18:00:00+09:00';importSchedule(db,changed);
    assert.equal((await request('/api/matches/'+id)).data.note,'다시 보기 메모');
    assert.equal((await request('/api/favorites/'+id,{method:'DELETE'})).r.status,200);
    assert.equal((await request('/api/matches?saved=1')).data.matches.length,0);
    assert.equal((await request('/api/favorites/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{'})).r.status,400);
    assert.equal((await fetch(base+'/.env')).status,404);
    assert.equal((await fetch(base+'/server/database.js')).status,404);
    assert.equal((await fetch(base+'/')).status,200);
    const imported=await request('/api/datasets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...seed,id:'my-copy'})});
    assert.equal(imported.r.status,201);
    assert.equal((await request('/api/meta?dataset='+imported.data.id)).data.total,26);
    assert.equal((await request('/api/meta?dataset='+imported.data.id,{headers:{Cookie:''}})).r.status,404);
    const invalid=await request('/api/datasets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...seed,id:'my-copy',matches:[{...seed.matches[0],team2:'MISSING'}]})});
    assert.equal(invalid.r.status,400);
    assert.equal((await request('/api/meta?dataset='+imported.data.id)).data.total,26);
    assert.equal((await request('/api/datasets?dataset='+imported.data.id,{method:'DELETE'})).r.status,200);
    const extra={...seed,id:'other-team',defaultTeam:'GEN',sourceName:'Test fixtures',displayColor:'#4075bc',matches:[{...seed.matches[0],id:'private-game',team1:'GEN',team2:'KT'}]};
    const added=await request('/api/datasets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(extra)});
    const combined=await request('/api/all');
    assert.equal(combined.data.matches.length,27);assert.ok(combined.data.matches.some(m=>m.original_id==='private-game'&&m.displayColor==='#4075bc'));
    assert.equal((await request('/api/all',{headers:{Cookie:''}})).data.matches.length,26);
    await request('/api/datasets?dataset='+added.data.id,{method:'DELETE'});
    const afterDelete=await request('/api/all');assert.equal(afterDelete.data.matches.length,26);assert.ok(afterDelete.data.matches.every(m=>m.original_id!=='private-game'));
    assert.equal((await request('/api/datasets?dataset=lck-2026',{method:'DELETE'})).r.status,200);
    assert.equal((await request('/api/datasets')).data.datasets.length,0);
    assert.equal((await request('/api/all')).data.matches.length,0);
    assert.equal((await request('/api/datasets',{headers:{Cookie:''}})).data.datasets.length,1);
    const restored=await request('/api/collect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({providerId:'panda-lck',teamId:'T1',year:2026,color:'#fa583b'})});
    assert.equal(restored.r.status,201);assert.equal((await request('/api/datasets')).data.datasets.length,1);
  }finally{await new Promise(resolve=>server.close(resolve));db.close();rmSync(dir,{recursive:true,force:true});}
});
