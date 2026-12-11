import {createHash} from 'node:crypto';
import {fail} from './supabase-client.js';

export function createSupabaseAuth(client,{secure=false}={}){
  const pending=new Map(),recent=new Map();
  const cookie=(name,value,age)=>`${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure?'; Secure':''}`;
  function write(res,data){res.setHeader('Set-Cookie',[cookie('md_access',data.access_token,2592000),cookie('md_refresh',data.refresh_token,2592000),cookie('lck_session','',0)]);}
  function clear(res){res.setHeader('Set-Cookie',[cookie('md_access','',0),cookie('md_refresh','',0),cookie('lck_session','',0)]);}
  function read(req,name){const value=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);return value&&/^[A-Za-z0-9._~-]{1,8192}$/.test(value)?value:null;}
  const publicUser=u=>({email:u.email,nickname:u.user_metadata?.nickname||'팬'});
  async function refresh(token){
    const key=createHash('sha256').update(token).digest('hex'),now=Date.now();
    for(const [k,v]of recent)if(v.until<now)recent.delete(k);
    if(recent.has(key))return recent.get(key).data;
    if(!pending.has(key))pending.set(key,client.request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:token}}).then(data=>{recent.set(key,{data,until:Date.now()+5000});return data;}).finally(()=>pending.delete(key)));
    return pending.get(key);
  }
  async function resolve(req,res){
    let token=read(req,'md_access');const refreshToken=read(req,'md_refresh');
    if(!token&&!refreshToken)return null;
    if(token){
      try{const user=await client.request('/auth/v1/user',{token});return {id:user.id,user:publicUser(user),token};}
      catch(e){if(![401,403].includes(e.status))throw e;}
    }
    if(!refreshToken){clear(res);return null;}
    try{
      const data=await refresh(refreshToken);write(res,data);token=data.access_token;
      const user=await client.request('/auth/v1/user',{token});return {id:user.id,user:publicUser(user),token};
    }catch(e){if([400,401,403].includes(e.status)){clear(res);return null;}throw e;}
  }
  async function submit(mode,input,res){
    const email=typeof input.email==='string'?input.email.trim().toLowerCase():'';
    if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'올바른 이메일 주소를 입력해 주세요.');
    if(typeof input.password!=='string'||input.password.length<10||input.password.length>128)throw fail(400,'비밀번호는 10~128자로 입력해 주세요.');
    const payload={email,password:input.password};
    if(mode==='register'){
      const nickname=typeof input.nickname==='string'?input.nickname.trim().normalize('NFC'):'';
      if(!/^[\p{L}\p{N}_ -]{2,20}$/u.test(nickname))throw fail(400,'닉네임은 한글·영문·숫자 등 2~20자로 입력해 주세요.');
      payload.data={nickname};
    }
    const data=await client.request(mode==='register'?'/auth/v1/signup':'/auth/v1/token?grant_type=password',{method:'POST',body:payload});
    if(!data.access_token)return {user:null,confirmationRequired:true,message:'가입 요청을 접수했습니다. 이메일의 인증 링크를 누른 뒤 로그인해 주세요.'};
    write(res,data);return {user:publicUser(data.user)};
  }
  async function logout(account,res){
    if(account)await client.request('/auth/v1/logout?scope=local',{token:account.token,method:'POST'});
    recent.clear();clear(res);
  }
  return {resolve,submit,logout};
}
