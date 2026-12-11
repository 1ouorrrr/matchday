import {readdirSync,readFileSync} from 'node:fs';
import {createSupabase} from '../server/supabase-client.js';
import {datasetDir,validateSchedule} from '../server/schedule.js';
const key=process.env.SUPABASE_SECRET_KEY;
if(!key)throw new Error('초기 데이터 입력용 SUPABASE_SECRET_KEY를 로컬 환경변수에 설정해 주세요.');
const client=createSupabase({key,admin:true});
for(const name of readdirSync(datasetDir).filter(n=>n.endsWith('.json'))){
  const data=validateSchedule(JSON.parse(readFileSync(new URL(name,datasetDir),'utf8')));
  const result=await client.request('/rest/v1/rpc/import_schedule',{method:'POST',body:{p_data:data,p_owner:null}});
  console.log(`Seeded ${result.id}: ${result.count} matches`);
}
