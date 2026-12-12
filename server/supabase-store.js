import {createHash} from 'node:crypto';
import {validateSchedule} from './schedule.js';
import {fail} from './supabase-client.js';

// 사용자 결정(2026-12-13): 한 사람이 추가할 수 있는 팀(개인 달력)은 최대 5개(표시 색 5가지와 같음). PC 배지 줄(최대 65%)이 가장 좁은 PC 폭·삭제 모드에서도 스크롤 없이 들어가는 수.
export const MAX_TEAMS=5;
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
    data.id=personalId(account.id,originalId);data.originalId=originalId;
    const mine=(await datasets()).filter(d=>d.personal);
    if(!mine.some(d=>d.id===data.id)&&mine.length>=MAX_TEAMS)throw fail(409,`팀은 최대 ${MAX_TEAMS}개까지 추가할 수 있습니다. 기존 팀을 삭제한 뒤 추가해 주세요.`);
    return client.request('/rest/v1/rpc/import_schedule',{method:'POST',token,body:{p_data:data}});
  }
  async function remove(id){
    return client.request('/rest/v1/rpc/remove_calendar',{method:'POST',token,body:{p_id:id}});
  }
  async function hasMatch(id,match){
    const found=await rows('matches',{dataset_id:'eq.'+id,id:'eq.'+match,select:'id'});return found.length>0;
  }
  async function note(id,match,method,text){
    if(method==='POST'){
      await client.request('/rest/v1/notes?on_conflict=user_id,dataset_id,match_id',{method,token,headers:{Prefer:'resolution=ignore-duplicates'},body:{user_id:account.id,dataset_id:id,match_id:match,note:''}});return {saved:true};
    }
    if(method==='PATCH'){
      const result=await client.request('/rest/v1/notes?on_conflict=user_id,dataset_id,match_id',{method:'POST',token,headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:{user_id:account.id,dataset_id:id,match_id:match,note:text}});
      if(!Array.isArray(result)||!result.length)throw fail(502,'메모를 저장하지 못했습니다.');return {saved:true,note:result[0].note};
    }
    const query=new URLSearchParams({dataset_id:'eq.'+id,match_id:'eq.'+match,user_id:'eq.'+account.id});
    await client.request('/rest/v1/notes?'+query,{method,token,headers:{Prefer:'return=representation'}});return {saved:false};
  }
  return {datasets,teams,matches,save,remove,note,hasMatch};
}
