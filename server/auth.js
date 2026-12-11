import {randomBytes,createHash,scrypt as scryptCallback,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(scryptCallback);
const digest=s=>createHash('sha256').update(s).digest('hex');
const fail=(status,message)=>Object.assign(new Error(message),{status});
const duration=30*86400000;
const passwordHash=(password,salt)=>scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
export function setupAuth(db){
  db.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,nickname TEXT NOT NULL,password_hash TEXT NOT NULL,salt TEXT NOT NULL,storage_id TEXT NOT NULL UNIQUE REFERENCES sessions(id),created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS auth_session_expiry ON auth_sessions(expires);`);
}
export function createAuth(db,{secure}){
  const attempts=new Map();
  const cookie=(res,raw)=>res.setHeader('Set-Cookie',`lck_session=${raw}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure?'; Secure':''}`);
  const publicUser=u=>({nickname:u.nickname,email:u.email});
  function resolve(raw,now){
    if(!raw)return null;
    const u=db.prepare('SELECT u.* FROM auth_sessions a JOIN users u ON u.id=a.user_id WHERE a.token_hash=? AND a.expires>?').get(digest(raw),now);
    return u?{session:{id:u.storage_id},user:publicUser(u)}:null;
  }
  function limit(ip){
    const now=Date.now();for(const [k,v]of attempts)if(v.until<now)attempts.delete(k);
    const bucket=attempts.get(ip)||{count:0,until:now+15*60000};attempts.set(ip,bucket);
    if(++bucket.count>15)throw fail(429,'로그인 요청이 많습니다. 15분 후 다시 시도해 주세요.');
  }
  function issue(res,id){const raw=randomBytes(32).toString('hex');db.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(digest(raw),id,Date.now()+duration);cookie(res,raw);}
  async function submit(mode,input,session,ip,res){
    limit(ip);
    const email=typeof input.email==='string'?input.email.trim().toLowerCase():'';
    if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'올바른 이메일 주소를 입력해 주세요.');
    if(typeof input.password!=='string'||input.password.length<10||input.password.length>128)throw fail(400,'비밀번호는 10~128자로 입력해 주세요.');
    if(mode==='register'){
      const nickname=typeof input.nickname==='string'?input.nickname.trim().normalize('NFC'):'';
      if(!/^[\p{L}\p{N}_ -]{2,20}$/u.test(nickname))throw fail(400,'닉네임은 한글·영문·숫자 등 2~20자로 입력해 주세요.');
      const salt=randomBytes(16).toString('hex'),hashed=(await passwordHash(input.password,salt)).toString('hex'),id=randomBytes(24).toString('hex');
      db.exec('BEGIN IMMEDIATE');
      try{
        if(db.prepare('SELECT id FROM users WHERE email=?').get(email))throw fail(409,'이미 가입된 이메일입니다. 로그인해 주세요.');
        if(db.prepare('SELECT id FROM users WHERE storage_id=?').get(session.id))throw fail(409,'이미 가입 처리된 세션입니다. 새로고침해 주세요.');
        db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)').run(id,email,nickname,hashed,salt,session.id,Date.now());
        // This existing anonymous storage becomes account storage. It is no longer a login token.
        db.prepare('UPDATE sessions SET expires=? WHERE id=?').run(Number.MAX_SAFE_INTEGER,session.id);
        issue(res,id);db.exec('COMMIT');return {nickname,email};
      }catch(e){db.exec('ROLLBACK');throw e;}
    }
    const u=db.prepare('SELECT * FROM users WHERE email=?').get(email);
    const actual=await passwordHash(input.password,u?.salt||'0'.repeat(32));
    if(!u||!timingSafeEqual(actual,Buffer.from(u.password_hash,'hex')))throw fail(401,'이메일 또는 비밀번호를 확인해 주세요.');
    issue(res,u.id);return publicUser(u);
  }
  function logout(raw,res){if(raw)db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').run(digest(raw));res.setHeader('Set-Cookie',`lck_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure?'; Secure':''}`);}
  return {resolve,submit,logout};
}
