import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {openDatabase,importSchedule} from '../server/database.js';
import {createApp} from '../server/app.js';
test('accounts: safe passwords, token rotation, guest data adoption, logout and cross-device ownership',async()=>{
  const db=openDatabase(':memory:'),origin='http://localhost:3000',server=createApp(db,{origin});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  const client=()=>({cookie:''});const a=client(),b=client();
  async function request(c,path,body,headers={}){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Cookie:c.cookie,Origin:origin,'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});const cookie=r.headers.get('set-cookie');if(cookie)c.cookie=cookie.split(';')[0];return {status:r.status,data:await r.json(),cookie};}
  try{
    await request(a,'/api/auth/me');await request(b,'/api/auth/me');const old=a.cookie;
    const seed=JSON.parse(readFileSync(new URL('../data/datasets/lck-2026.json',import.meta.url),'utf8'));seed.id='account-fixture';
    assert.equal((await request(a,'/api/datasets',seed)).status,401);
    assert.equal((await request(a,'/api/collect',{providerId:'mlb'})).status,401);
    // Simulate existing guest data from before accounts were introduced.
    const storage=createHash('sha256').update(old.split('=')[1]).digest('hex');
    importSchedule(db,seed);db.prepare('UPDATE datasets SET owner=? WHERE id=?').run(storage,seed.id);
    const imported={data:{id:seed.id}},match=seed.matches[0].id;
    db.prepare('INSERT INTO favorites VALUES(?,?,?,?)').run(storage,seed.id,match,'legacy note');
    const password=randomBytes(20).toString('hex'),input={email:'TEST@example.invalid',password,nickname:'테스트팬'};
    assert.equal((await request(a,'/api/auth/register',{...input,email:'bad@@a.co'})).status,400);
    assert.equal((await request(a,'/api/auth/register',{...input,nickname:'<script>'})).status,400);
    assert.equal((await request(a,'/api/auth/register',input,{Origin:'https://evil.example'})).status,403);
    const registered=await request(a,'/api/auth/register',input);assert.equal(registered.status,200);assert.equal(registered.data.user.nickname,'테스트팬');assert.notEqual(a.cookie,old);assert.match(registered.cookie,/HttpOnly/);assert.match(registered.cookie,/SameSite=Strict/);
    const user=db.prepare('SELECT * FROM users').get();assert.notEqual(user.password_hash,password);assert.equal(user.password_hash.length,128);assert.ok(user.salt);assert.equal(db.prepare('SELECT expires FROM sessions WHERE id=?').get(user.storage_id).expires,Number.MAX_SAFE_INTEGER);
    assert.equal((await request(a,'/api/meta?dataset='+imported.data.id)).status,200);
    assert.equal((await request(b,'/api/meta?dataset='+imported.data.id)).status,404);
    assert.equal((await request({cookie:old},'/api/meta?dataset='+imported.data.id)).status,404);
    assert.equal((await request(b,'/api/auth/register',input)).status,409);
    assert.equal((await request(b,'/api/auth/login',{email:input.email,password:password+'x'})).status,401);
    assert.equal((await request(b,'/api/auth/login',{email:'test@example.invalid',password})).status,200);
    assert.equal((await request(b,'/api/meta?dataset='+imported.data.id)).status,200);
    assert.equal((await request(b,'/api/matches/'+match+'?dataset='+imported.data.id)).data.saved,1);
    const token=a.cookie;await request(a,'/api/auth/logout',{});
    assert.equal((await request({cookie:token},'/api/auth/me')).data.user,null);
    assert.equal((await request(a,'/api/meta?dataset='+imported.data.id)).status,404);
    assert.equal((await request(b,'/api/auth/me')).data.user.nickname,'테스트팬');
    assert.equal((await request(a,'/api/auth/login',{email:input.email,password})).status,200);
    assert.equal((await request(a,'/api/meta?dataset='+imported.data.id)).status,200);
  }finally{await new Promise(resolve=>server.close(resolve));db.close();}
});
