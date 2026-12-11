import {createSupabaseApp} from '../server/supabase-app.js';

// Vercel invokes the request listener; never bind a port in a function.
// The rewrite "/api/:path*" -> "/api/index" appends ?path=<segment> to the query.
// The app rejects unknown query keys, so strip that injected key before routing.
export function stripRewriteParam(rawUrl){
  const u=new URL(rawUrl||'/','http://internal');
  if(!u.searchParams.has('path'))return rawUrl;
  u.searchParams.delete('path');
  return u.pathname+u.search;
}
let handler;
export default async function(req,res){
  try{
    req.url=stripRewriteParam(req.url);
    if(!handler)handler=createSupabaseApp().listeners('request')[0];
    return await handler(req,res);
  }catch{
    res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:'서비스 연결 설정을 확인하고 있습니다. 잠시 후 다시 시도해 주세요.'}));
  }
}
