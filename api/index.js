import {createSupabaseApp} from '../server/supabase-app.js';

// Vercel invokes the request listener; never bind a port in a function.
let handler;
export default async function(req,res){
  try{
    if(!handler)handler=createSupabaseApp().listeners('request')[0];
    return await handler(req,res);
  }catch{
    res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:'서비스 연결 설정을 확인하고 있습니다. 잠시 후 다시 시도해 주세요.'}));
  }
}
