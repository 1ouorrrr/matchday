import {createHash} from 'node:crypto';
import {validateSchedule} from './schedule.js';
import {fail} from './supabase-client.js';

export const personalId=(userId,originalId)=>'u-'+createHash('sha256').update(userId+':'+originalId).digest('hex').slice(0,40);
export function createSupabaseStore(client,account){
  const token=account?.token;
  const rows=(table,params)=>client.rows(table,params,token);
  async function datasets(){const [data,hidden]=await Promise.all([rows('datasets',{select:'id,owner,metadata',order:'id'}),account?rows('hidden_datasets',{user_id:'eq.'+account.id,order:'dataset_id'}):[]]);const removed=new Set(hidden.map(d=>d.dataset_id));return data.map(x=>({...x.metadata,id:x.id,personal:!!x.owner})).filter(x=>x.enabled!==false&&!removed.has(x.id));}
  const teams=id=>rows('teams',{dataset_id:'eq.'+id,order:'id'});
  async function matches(id){
    const [matches,notes]=await Promise.all([rows('matches',{dataset_id:'eq.'+id,order:'starts_at,id'}),account?rows('notes',{dataset_id:'eq.'+id,user_id:'eq.'+account.id,order:'match_id'}):[]]);
    const map=new Map(notes.map(n=>[n.match_id,n.note]));return matches.map(m=>({...m,starts_at:new Date(m.starts_at).toISOString(),saved:Number(map.has(m.id)),note:map.get(m.id)||''}));
  }
  async function save(input){
    if(!account)throw fail(401,'로그인이 필요합니다.');
    const data=structuredClone(validateSchedule(input)),originalId=data.id;
    if(originalId==='local-lck-2026-T1'){
      if((await datasets()).some(d=>d.id==='lck-2026'))return {id:'lck-2026',count:(await matches('lck-2026')).length,reused:true};
      return client.request('/rest/v1/rpc/restore_calendar',{method:'POST',token,body:{p_id:'lck-2026'}});
    }
    data.id=personalId(account.id,originalId);data.originalId=originalId;
    return client.request('/rest/v1/rpc/import_schedule',{method:'POST',token,body:{p_data:data}});
  }
  async function remove(id){
    return client.request('/rest/v1/rpc/remove_calendar',{method:'POST',token,body:{p_id:id}});
  }
  async function note(id,match,method,text){
    const query=new URLSearchParams({dataset_id:'eq.'+id,match_id:'eq.'+match,user_id:'eq.'+account.id});
    if(method==='POST'){
      await client.request('/rest/v1/notes?on_conflict=user_id,dataset_id,match_id',{method,token,headers:{Prefer:'resolution=ignore-duplicates'},body:{user_id:account.id,dataset_id:id,match_id:match,note:''}});return {saved:true};
    }
    const result=await client.request('/rest/v1/notes?'+query,{method,token,headers:{Prefer:'return=representation'},...(method==='PATCH'?{body:{note:text}}:{})});
    if(method==='PATCH'&&!result.length)throw fail(404,'먼저 메모를 저장해 주세요.');return method==='PATCH'?{updated:true}:{saved:false};
  }
  return {datasets,teams,matches,save,remove,note};
}
