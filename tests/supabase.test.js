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
  await assert.rejects(store.note('d','m1','PATCH','changed'),/먼저/);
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
