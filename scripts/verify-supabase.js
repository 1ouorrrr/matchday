// Explicit live verification: disposable synthetic users only, deleted in finally.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createSupabase} from '../server/supabase-client.js';
import {createSupabaseStore} from '../server/supabase-store.js';
if(!process.argv.includes('--allow-test-users'))throw new Error('이 검사는 임시 테스트 계정 2개를 만들고 제거합니다. 실행하려면 --allow-test-users를 지정하세요.');
if(!process.env.SUPABASE_SECRET_KEY)throw new Error('실제 RLS 검증에는 일회성 관리자 키 설정이 필요합니다.');
const admin=createSupabase({key:process.env.SUPABASE_SECRET_KEY,admin:true}),client=createSupabase(),created=[];
try{
  const accounts=[];
  for(let i=0;i<2;i++){
    const email=`matchday-test-${randomUUID()}@example.invalid`,password=randomBytes(32).toString('base64url');
    const user=await admin.request('/auth/v1/admin/users',{method:'POST',body:{email,password,email_confirm:true,user_metadata:{nickname:'검증계정'}}});created.push(user.id);
    const session=await client.request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});accounts.push({id:user.id,token:session.access_token});
  }
  const [a,b]=accounts,sa=createSupabaseStore(client,a),sb=createSupabaseStore(client,b);
  const data=JSON.parse(readFileSync(new URL('../examples/football-demo.json',import.meta.url),'utf8'));data.id='verify-'+randomUUID();
  const saved=await sa.save(data),id=saved.id,match=data.matches[0].id;
  assert((await sa.datasets()).some(d=>d.id===id));assert(!(await sb.datasets()).some(d=>d.id===id));
  assert.equal((await client.rows('matches',{dataset_id:'eq.'+id},b.token)).length,0);
  await sa.note(id,match,'POST');await sa.note(id,match,'PATCH','검증용 메모 수정');
  assert.equal((await sa.matches(id)).find(m=>m.id===match).note,'검증용 메모 수정');
  await sa.save(data);assert.equal((await sa.matches(id)).find(m=>m.id===match).note,'검증용 메모 수정');
  await assert.rejects(sb.remove(id));
  await sa.note(id,match,'DELETE');assert.equal((await sa.matches(id)).find(m=>m.id===match).saved,0);
  await sa.remove(id);assert(!(await sa.datasets()).some(d=>d.id===id));
  const publicRows=await client.rows('datasets',{owner:'is.null'});assert.equal(publicRows.length,0,'기본 공용 일정은 없어야 합니다.');
  console.log('PASS: live Supabase Auth, CRUD, user isolation, stable memos and empty default.');
}finally{
  for(const id of created)await admin.request('/auth/v1/admin/users/'+id,{method:'DELETE'});
  console.log('Disposable verification accounts removed.');
}
