import {resetLoginCache} from './cache.js';
const $=id=>document.getElementById(id);
const registering=location.pathname==='/signup';
const title=registering?'회원가입':'로그인';
document.title=title+' — MATCHDAY';$('account-title').textContent=title;
$(registering?'account-register-tab':'account-login-tab').setAttribute('aria-current','page');
$('account-register-fields').hidden=!registering;
$('account-password').autocomplete=registering?'new-password':'current-password';
$('account-password-confirm').required=$('account-name').required=registering;
$('account-submit').textContent=registering?'가입하기':'로그인';
$('account-submit').disabled=true;
async function request(path,body){
  const res=await fetch(path,{credentials:'same-origin',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'요청을 처리하지 못했습니다.');return data;
}
request('/api/auth/me').then(({user})=>{if(user)location.replace('/');else $('account-submit').disabled=false;}).catch(()=>{$('account-error').textContent='서버에 연결하지 못했습니다. 잠시 후 페이지를 새로고침해 주세요.';});
$('account-form').onsubmit=async event=>{
  event.preventDefault();const button=$('account-submit');if(button.disabled)return;$('account-error').textContent='';
  const password=$('account-password').value;
  if(registering&&password!==$('account-password-confirm').value){$('account-error').textContent='비밀번호 확인이 일치하지 않습니다.';$('account-password-confirm').focus();return;}
  button.disabled=true;
  try{
    const result=await request('/api/auth/'+(registering?'register':'login'),{email:$('account-email').value,password,...(registering?{nickname:$('account-name').value}:{})});
    $('account-form').reset();
    if(result.confirmationRequired){$('account-error').textContent=result.message;button.disabled=false;return;}
    await resetLoginCache().catch(()=>{});
    location.replace('/');
  }
  catch(e){$('account-error').textContent=e.message;button.disabled=false;}
};
