import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupabase} from '../server/supabase-client.js';
import {createSupabaseAuth} from '../server/supabase-auth.js';
import {createSupabaseStore} from '../server/supabase-store.js';
import {createSupabaseApp} from '../server/supabase-app.js';

test('Supabase client uses user JWT, rejects service keys at runtime and paginates beyond 1000',async()=>{
  assert.throws(()=>createSupabase({url:'https://example.supabase.co',key:'sb_secret_test'}),/RLS/);
  const calls=[];const client=createSupabase({url:'https://example.supabase.co',key:'sb_publishable_test',fetchImpl:async(url,options)=>{
    calls.push(options);assert.equal(options.headers.Authorization,'Bearer user-jwt');
    const offset=Number(url.searchParams.get('offset'));return new Response(JSON.stringify(Array.from({length:offset<1000?500:1},(_,i)=>({id:offset+i}))));
  }});
  const rows=await client.rows('matches',{},'user-jwt');assert.equal(rows.length,1001);assert.equal(calls.length,3);
});
test('Supabase Auth verifies user remotely, rotates cookies and handles email confirmation',async()=>{
  const paths=[],client={request:async(path,{token}={})=>{
    paths.push(path);
    if(path==='/auth/v1/user'){if(token==='expired')throw Object.assign(Error(),{status:401});return {id:'user-a',email:'test@example.invalid',user_metadata:{nickname:'팬'}};}
    if(path.includes('refresh_token'))return {access_token:'fresh',refresh_token:'rotated'};
    if(path==='/auth/v1/signup')return {user:{id:'user-a'}};
    return null;
  }};
  const headers={},res={setHeader:(k,v)=>headers[k]=v},auth=createSupabaseAuth(client,{secure:true});
  const user=await auth.resolve({headers:{cookie:'md_access=expired; md_refresh=old'}},res);
  assert.equal(user.id,'user-a');assert.equal(user.token,'fresh');assert(paths.includes('/auth/v1/token?grant_type=refresh_token'));
  assert(headers['Set-Cookie'][0].includes('HttpOnly; SameSite=Lax'));assert(headers['Set-Cookie'][0].includes('Secure'));
  const registered=await auth.submit('register',{email:'test@example.invalid',password:'example-password-123',nickname:'테스트'},res);
  assert.equal(registered.confirmationRequired,true);assert.equal(registered.user,null);
  await auth.logout(user,res);assert(headers['Set-Cookie'][0].includes('Max-Age=0'));
});
test('Supabase store returns only own notes and preserves empty memos on POST',async()=>{
  const calls=[],client={rows:async(table)=>table==='matches'?[{id:'m1',starts_at:'2026-04-01T10:00:00+00:00'}]:[{match_id:'m1',note:'내 메모'}],request:async(path,options)=>{calls.push({path,options});return [];}};
  const store=createSupabaseStore(client,{id:'user-a',token:'jwt-a'});
  assert.equal((await store.matches('d'))[0].note,'내 메모');
  await store.note('d','m1','POST');assert.equal(calls[0].options.headers.Prefer,'resolution=ignore-duplicates');assert.equal(calls[0].options.body.user_id,'user-a');
});
test('Supabase store PATCH upserts the note in one request as the logged-in user',async()=>{
  const calls=[],client={request:async(path,options)=>{calls.push({path,options});return [{note:options.body.note}];}};
  const store=createSupabaseStore(client,{id:'user-a',token:'jwt-a'});
  const result=await store.note('d','m1','PATCH','새 메모');
  assert.deepEqual(result,{saved:true,note:'새 메모'});assert.equal(calls.length,1);
  const [{path,options}]=calls;
  assert.equal(path,'/rest/v1/notes?on_conflict=user_id,dataset_id,match_id');assert.equal(options.method,'POST');assert.equal(options.token,'jwt-a');
  assert.equal(options.headers.Prefer,'resolution=merge-duplicates,return=representation');
  assert.deepEqual(options.body,{user_id:'user-a',dataset_id:'d',match_id:'m1',note:'새 메모'});
});
test('Supabase store PATCH fails with 502 when upsert returns no row',async()=>{
  for(const empty of [[],null]){
    const store=createSupabaseStore({request:async()=>empty},{id:'user-a',token:'jwt-a'});
    await assert.rejects(store.note('d','m1','PATCH','x'),e=>e.status===502);
  }
});
test('Supabase store DELETE removes only own note and returns saved:false',async()=>{
  const calls=[],store=createSupabaseStore({request:async(path,options)=>{calls.push({path,options});return [];}},{id:'user-a',token:'jwt-a'});
  assert.deepEqual(await store.note('d','m1','DELETE'),{saved:false});assert.equal(calls.length,1);assert.equal(calls[0].options.method,'DELETE');
  const q=new URLSearchParams(calls[0].path.split('?')[1]);assert.equal(q.get('user_id'),'eq.user-a');assert.equal(q.get('dataset_id'),'eq.d');assert.equal(q.get('match_id'),'eq.m1');
});
test('Supabase store.hasMatch queries one match by dataset and id',async()=>{
  const queries=[];let found=[{id:'m1'}];
  const store=createSupabaseStore({rows:async(table,params,token)=>{queries.push({table,params,token});return found;}},{id:'user-a',token:'jwt-a'});
  assert.equal(await store.hasMatch('d','m1'),true);
  assert.equal(queries[0].table,'matches');assert.equal(queries[0].params.dataset_id,'eq.d');assert.equal(queries[0].params.id,'eq.m1');assert.equal(queries[0].params.select,'id');assert.equal(queries[0].token,'jwt-a');
  found=[];assert.equal(await store.hasMatch('d','nope'),false);
});
test('Supabase HTTP blocks unauthenticated writes and wrong origins before DB mutation',async t=>{
  let mutations=0;
  const server=createSupabaseApp({client:{},origin:'http://localhost',auth:{resolve:async()=>null},storeFor:()=>({save:()=>{mutations++;}})});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const a=await fetch(base+'/api/datasets',{method:'POST',headers:{Origin:'http://localhost','Content-Type':'application/json'},body:'{}'});assert.equal(a.status,401);
  const b=await fetch(base+'/api/datasets',{method:'DELETE',headers:{Origin:'https://other.example'}});assert.equal(b.status,403);
  const c=await fetch(base+'/.env');assert.equal(c.status,404);assert.equal(mutations,0);
});
test('Supabase HTTP PATCH favorites: upsert contract, 404 for unknown match, 400 for bad body, 403 for wrong origin, 401 without login',async t=>{
  const notes=[],checks=[];let signedIn=true;
  const store={datasets:async()=>[{id:'d'}],hasMatch:async(d,id)=>{checks.push([d,id]);return id==='m1';},note:async(d,id,method,text)=>{notes.push({d,id,method,text});return {saved:true,note:text};}};
  const server=createSupabaseApp({client:{},origin:'http://localhost',auth:{resolve:async()=>signedIn?{id:'user-a',token:'jwt-a'}:null},storeFor:()=>store});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const patch=(id,body,headers={})=>fetch(base+'/api/favorites/'+id,{method:'PATCH',headers:{Origin:'http://localhost','Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)});
  const ok=await patch('m1',{note:'  새 메모  '});assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{saved:true,note:'새 메모'});
  assert.deepEqual(notes,[{d:'d',id:'m1',method:'PATCH',text:'새 메모'}]);
  const missing=await patch('nope',{note:'x'});assert.equal(missing.status,404);assert.equal(notes.length,1,'없는 경기는 upsert를 호출하지 않는다');
  assert.equal((await patch('m1',{note:'가'.repeat(301)})).status,400);
  assert.equal((await patch('m1',{note:1})).status,400);
  assert.equal((await patch('m1',{note:'x',extra:1})).status,400);
  assert.equal((await patch('m1','{')).status,400);
  assert.equal((await patch('m1',{note:'x'},{Origin:'https://evil.example'})).status,403);
  assert.equal(notes.length,1);
  signedIn=false;assert.equal((await patch('m1',{note:'x'})).status,401);assert.equal(notes.length,1);
  signedIn=true;checks.length=0;
  const post=await fetch(base+'/api/favorites/m1',{method:'POST',headers:{Origin:'http://localhost'}});assert.equal(post.status,200);assert.equal(notes.at(-1).method,'POST');
  const del=await fetch(base+'/api/favorites/m1',{method:'DELETE',headers:{Origin:'http://localhost'}});assert.equal(del.status,200);assert.equal(notes.at(-1).method,'DELETE');
});
