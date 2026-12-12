// 공용 대회 정보 캐시(public.provider_cache). 읽기는 publishable 키, 쓰기는 PROVIDER_CACHE_TOKEN을 아는 서버만
// put_provider_cache 함수로 한다(관리자 키 사용 안 함). 실패해도 외부 API 조회로 넘어가도록 오류를 삼킨다.
export function createSharedCache(client,token=process.env.PROVIDER_CACHE_TOKEN){
  return {
    async get(key,maxAgeMs){
      try{
        const rows=await client.request('/rest/v1/provider_cache?'+new URLSearchParams({select:'payload,fetched_at',key:'eq.'+key}));
        const row=Array.isArray(rows)&&rows[0];
        return row&&Date.now()-Date.parse(row.fetched_at)<=maxAgeMs?row.payload:null;
      }catch{return null;}
    },
    async put(key,payload){
      if(!token)return;
      try{await client.request('/rest/v1/rpc/put_provider_cache',{method:'POST',body:{p_key:key,p_payload:payload,p_token:token}});}catch(e){console.warn('provider cache write failed',e.status||'',e.code||'');}
    },
  };
}
