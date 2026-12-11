export const fail=(status,message)=>Object.assign(new Error(message),{status});

// All browser requests go through our HTTP server. No service key is used here.
export function createSupabase({url=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY,fetchImpl=fetch,admin=false}={}){
  if(!url||!key)throw new Error('SUPABASE_URL과 SUPABASE_PUBLISHABLE_KEY를 .env에 설정해 주세요.');
  const parsed=new URL(url);
  if(parsed.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(parsed.hostname))throw new Error('Supabase URL은 HTTPS여야 합니다.');
  if(parsed.pathname!=='/'||parsed.search||parsed.hash||parsed.username||parsed.password)throw new Error('Supabase 프로젝트의 기본 URL을 입력해 주세요.');
  let keyRole;try{keyRole=JSON.parse(Buffer.from(key.split('.')[1]||'','base64url')).role;}catch{}
  if(!admin&&(key.startsWith('sb_secret_')||keyRole==='service_role'))throw new Error('웹앱에는 publishable/anon 키를 사용하세요. service_role 키는 RLS를 우회합니다.');
  async function request(path,{token,method='GET',body,headers={}}={}){
    const h={apikey:key,...headers};
    if(token)h.Authorization=`Bearer ${token}`;
    else if(key.split('.').length===3)h.Authorization=`Bearer ${key}`;
    if(body!==undefined)h['Content-Type']='application/json';
    let res;try{res=await fetchImpl(new URL(path,parsed),{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});}catch{throw fail(503,'Supabase에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');}
    const text=await res.text();let data;try{data=text?JSON.parse(text):null;}catch{throw fail(502,'Supabase 응답 형식을 확인할 수 없습니다.');}
    if(!res.ok){
      const code=data?.error_code||data?.code;
      const error=fail(res.status===429?429:res.status>=500?503:res.status,
        code==='email_not_confirmed'?'이메일 인증 후 로그인해 주세요.':
        code==='invalid_credentials'?'이메일 또는 비밀번호를 확인해 주세요.':
        res.status===429?'요청이 많습니다. 잠시 후 다시 시도해 주세요.':
        code==='23505'?'이미 등록된 정보입니다.':
        code==='42501'?'접근 권한이 없거나 개인 달력 등록 한도를 초과했습니다.':
        res.status===401?'로그인이 만료되었습니다. 다시 로그인해 주세요.':
        res.status>=500?'데이터 저장소에 연결하지 못했습니다.': 'Supabase 요청을 처리하지 못했습니다. 설정과 입력을 확인해 주세요.');
      error.code=code;throw error;
    }
    return data;
  }
  async function rows(table,params={},token){
    const result=[];let offset=0;
    for(;;){
      const query=new URLSearchParams({...params,limit:'500',offset:String(offset)});
      const page=await request('/rest/v1/'+table+'?'+query,{token});
      if(!Array.isArray(page))throw fail(502,'DB 응답을 확인할 수 없습니다.');
      result.push(...page);if(page.length<500)return result;offset+=500;
      if(offset>150000)throw fail(413,'조회 범위를 초과했습니다.');
    }
  }
  return {request,rows};
}
