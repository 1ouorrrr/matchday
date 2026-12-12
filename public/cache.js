const metaFields=['id','title','subtitle','sport','season','isDemo','defaultTeam','defaultTeamLabel','displayColor','coverage','verifiedAt','sourceName','sourceUrl','timeNote','sources'];
const matchFields=['id','dataset_id','date','time','starts_at','team1','team2','status','score1','score2','stage','format','venue'];
const pick=(value,keys)=>Object.fromEntries(keys.filter(k=>value[k]!==undefined).map(k=>[k,value[k]]));
export function makeSnapshot(entries){
  return {version:1,savedAt:new Date().toISOString(),entries:entries.map(({meta,matches})=>({meta:{...pick(meta,metaFields),teams:meta.teams.map(t=>pick(t,['id','name','color','short_name']))},matches:matches.map(m=>pick(m,matchFields))}))};
}
export function readCached(snapshot,path,dataset){
  if(!snapshot||snapshot.version!==1)return null;
  const url=new URL(path,'http://cache.local'),entries=snapshot.entries;
  if(url.pathname==='/api/datasets')return {datasets:entries.map(x=>x.meta)};
  if(url.pathname==='/api/all'){
    const registered=entries.filter(x=>x.meta.defaultTeam),teams=[],matches=[],seen=new Set();
    for(const {meta:d,matches:rows} of registered){
      teams.push(...d.teams.map(t=>({...t,id:d.id+'--'+t.id})));
      for(const m of rows){if(m.team1!==d.defaultTeam&&m.team2!==d.defaultTeam)continue;const key=d.sourceName+':'+m.id;if(seen.has(key))continue;seen.add(key);matches.push({...m,original_id:m.id,id:d.id+'--'+m.id,team1:d.id+'--'+m.team1,team2:d.id+'--'+m.team2,displayColor:d.displayColor||'#fa583b',sourceTitle:d.title,sourceTimeNote:d.timeNote});}
    }
    matches.sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
    return {matches,meta:{title:'등록한 팀 전체',subtitle:registered.map(x=>x.meta.defaultTeamLabel||x.meta.defaultTeam).join(' · '),defaultTeamLabel:'ALL',teams,coverage:`기기에 저장된 ${registered.length}개 팀 달력 · ${matches.length}경기`,timeNote:'로그아웃 상태에서는 이 기기에 저장된 일정만 볼 수 있습니다.',isDemo:false,verifiedAt:snapshot.savedAt.slice(0,10),sources:registered.map(x=>({name:x.meta.title,url:x.meta.sourceUrl}))}};
  }
  const entry=entries.find(x=>x.meta.id===dataset)||(!dataset?entries[0]:null);if(!entry)return null;
  if(url.pathname==='/api/meta')return {...entry.meta,total:entry.matches.length};
  if(url.pathname==='/api/matches'){const team=url.searchParams.get('team');return {matches:entry.matches.filter(m=>!team||m.team1===team||m.team2===team)};}
  if(url.pathname.startsWith('/api/matches/'))return entry.matches.find(m=>m.id===decodeURIComponent(url.pathname.slice('/api/matches/'.length)))||null;
  return null;
}
function open(){return new Promise((resolve,reject)=>{const request=indexedDB.open('matchday-device',1);request.onupgradeneeded=()=>request.result.createObjectStore('schedules');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
async function transaction(mode,action){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('schedules',mode);const request=action(tx.objectStore('schedules'));let value;request.onsuccess=()=>{value=request.result;};tx.oncomplete=()=>{db.close();resolve(value);};tx.onerror=()=>{db.close();reject(tx.error);};tx.onabort=()=>{db.close();reject(tx.error||new Error('기기 저장을 완료하지 못했습니다.'));};});}
// A new login invalidates pending writes from older tabs without storing an account identifier.
export const cacheVersionKey='matchday-cache-version';
function currentVersion(){
  try{return localStorage.getItem(cacheVersionKey)||'latest';}catch{return null;}
}
const pageVersion=currentVersion();
export async function resetLoginCache(){
  const version=crypto.randomUUID();
  localStorage.setItem(cacheVersionKey,version);
  await transaction('readwrite',store=>store.clear());
}
export async function readSnapshot(){
  if(!pageVersion)return null;
  const snapshot=await transaction('readonly',store=>store.get(pageVersion));
  return pageVersion===currentVersion()&&snapshot?.version===1&&Array.isArray(snapshot.entries)?snapshot:null;
}
export const writeSnapshot=snapshot=>transaction('readwrite',store=>{
  if(!pageVersion||pageVersion!==currentVersion())return store.get('skip');
  return store.put(snapshot,pageVersion);
});
export const clearSnapshot=()=>transaction('readwrite',store=>store.delete(pageVersion));
