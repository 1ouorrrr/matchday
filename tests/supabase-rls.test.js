import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

test('PostgreSQL migration and RLS: isolation, import rollback, memo update/delete, team deletion', {skip:!process.env.PGLITE_TEST_MODULE},async()=>{
  const {PGlite}=await import(pathToFileURL(process.env.PGLITE_TEST_MODULE).href),db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
      create function auth.role() returns text language sql stable as 'select current_setting(''request.jwt.claim.role'',true)';
      grant usage on schema auth to anon,authenticated,service_role;
      grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;`);
    await db.exec(readFileSync(new URL('../supabase/migrations/202612120001_matchday.sql',import.meta.url),'utf8'));
    const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
    await db.query('insert into auth.users values ($1),($2)',[a,b]);
    async function as(role,id=''){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[id,role]);await db.exec('set role '+role);}
    const data=JSON.parse(readFileSync(new URL('../data/datasets/lck-2026.json',import.meta.url),'utf8'));
    await as('service_role');await db.query('select public.import_schedule($1::jsonb,null)',[JSON.stringify(data)]);
    await as('anon');assert.equal((await db.query('select * from public.matches')).rows.length,26);
    await assert.rejects(db.query("delete from public.datasets where id='lck-2026'"));
    await as('authenticated',a);const privateData={...data,id:'private-a'};
    await db.query('select public.import_schedule($1::jsonb)',[JSON.stringify(privateData)]);
    await db.query('insert into public.notes values($1,$2,$3,$4)',[a,'private-a',data.matches[0].id,'첫 메모']);
    await db.query('update public.notes set note=$1 where user_id=$2',['수정 메모',a]);
    assert.equal((await db.query('select note from public.notes')).rows[0].note,'수정 메모');
    privateData.matches[0].startsAt='2026-04-01T20:00:00+09:00';
    await db.query('select public.import_schedule($1::jsonb)',[JSON.stringify(privateData)]);
    assert.equal((await db.query('select note from public.notes')).rows[0].note,'수정 메모');
    const broken=structuredClone(privateData);broken.matches[0].team2='MISSING';
    await assert.rejects(db.query('select public.import_schedule($1::jsonb)',[JSON.stringify(broken)]));
    assert.equal((await db.query("select count(*)::int n from public.matches where dataset_id='private-a'")).rows[0].n,26);
    await as('authenticated',b);
    assert.equal((await db.query("select * from public.datasets where id='private-a'")).rows.length,0);
    assert.equal((await db.query('select * from public.notes')).rows.length,0);
    assert.equal((await db.query("delete from public.datasets where id='private-a' returning id")).rows.length,0);
    await assert.rejects(db.query('select public.import_schedule($1::jsonb,$2)',[JSON.stringify({...data,id:'stolen'}),a]));
    await assert.rejects(db.query('insert into public.notes values($1,$2,$3,$4)',[b,'private-a',data.matches[0].id,'침입']));
    await as('authenticated',a);
    await db.query('delete from public.notes where user_id=$1',[a]);assert.equal((await db.query('select * from public.notes')).rows.length,0);
    await db.query('insert into public.notes values($1,$2,$3,$4)',[a,'private-a',data.matches[0].id,'삭제될 메모']);
    await db.query("delete from public.datasets where id='private-a'");
    assert.equal((await db.query("select * from public.matches where dataset_id='private-a'")).rows.length,0);
    assert.equal((await db.query('select * from public.notes')).rows.length,0);
    await db.query('select public.remove_calendar($1)',['lck-2026']);
    assert.equal((await db.query('select * from public.hidden_datasets')).rows.length,1);
    await as('authenticated',b);assert.equal((await db.query('select * from public.hidden_datasets')).rows.length,0);
    assert.equal((await db.query("select * from public.datasets where id='lck-2026'")).rows.length,1);
    await as('authenticated',a);await db.query('select public.restore_calendar($1)',['lck-2026']);
    assert.equal((await db.query('select * from public.hidden_datasets')).rows.length,0);
  }finally{await db.close();}
});
