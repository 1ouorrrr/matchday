// Read-only SQLite input. Password hashes and old sessions are NEVER uploaded.
import {DatabaseSync} from 'node:sqlite';
import {createSupabase} from '../server/supabase-client.js';
import {personalId} from '../server/supabase-store.js';
import {validateSchedule} from '../server/schedule.js';
const email=process.env.LEGACY_USER_EMAIL?.trim().toLowerCase(),userId=process.env.SUPABASE_MIGRATION_USER_ID,key=process.env.SUPABASE_SECRET_KEY;
if(!email||!userId||!key)throw new Error('LEGACY_USER_EMAIL, SUPABASE_MIGRATION_USER_ID, SUPABASE_SECRET_KEY가 필요합니다. 채팅에 키를 붙여 넣지 마세요.');
const client=createSupabase({key,admin:true});
const target=await client.request('/auth/v1/admin/users/'+encodeURIComponent(userId));
if(target.email?.toLowerCase()!==email)throw new Error('기존 계정과 새 계정의 이메일이 다릅니다. 이전을 중단했습니다.');
const db=new DatabaseSync(process.env.LEGACY_DB_PATH||'./data/lck.sqlite',{readOnly:true});
try{
  const old=db.prepare('SELECT storage_id FROM users WHERE email=?').get(email);if(!old)throw new Error('이전할 기존 계정을 찾지 못했습니다.');
  const rows=db.prepare('SELECT id,metadata FROM datasets WHERE owner=?').all(old.storage_id),mapping=new Map();
  const plans=rows.map(row=>{
    const meta=JSON.parse(row.metadata),id=personalId(userId,meta.originalId||row.id);mapping.set(row.id,id);
    const data={...meta,id,teams:db.prepare('SELECT id,name,color,short_name FROM teams WHERE dataset_id=?').all(row.id).map(t=>({id:t.id,name:t.name,color:t.color,shortName:t.short_name})),
      matches:db.prepare('SELECT * FROM matches WHERE dataset_id=?').all(row.id).map(m=>({id:m.id,startsAt:m.starts_at,team1:m.team1,team2:m.team2,status:m.status,score1:m.score1,score2:m.score2,stage:m.stage,format:m.format,venue:m.venue}))};
    validateSchedule(data);return data;
  });
  const notes=db.prepare('SELECT dataset_id,match_id,note FROM favorites WHERE session_id=?').all(old.storage_id);
  const hidden=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='hidden_datasets'").get()?db.prepare('SELECT dataset_id FROM hidden_datasets WHERE session_id=?').all(old.storage_id):[];
  console.log(`Ready: ${plans.length} personal calendars, ${notes.length} memos. SQLite remains unchanged.`);
  if(!process.argv.includes('--apply')){console.log('Dry run only. Review the target account, then run with --apply.');}
  else{
    for(const data of plans)await client.request('/rest/v1/rpc/import_schedule',{method:'POST',body:{p_data:data,p_owner:userId}});
    for(const n of notes)await client.request('/rest/v1/notes?on_conflict=user_id,dataset_id,match_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{user_id:userId,dataset_id:mapping.get(n.dataset_id)||n.dataset_id,match_id:n.match_id,note:n.note}});
    for(const h of hidden)await client.request('/rest/v1/hidden_datasets?on_conflict=user_id,dataset_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:{user_id:userId,dataset_id:h.dataset_id}});
    console.log('Migration finished. Sign in and verify calendars and memos. Keep the original SQLite backup.');
  }
}finally{db.close();}
