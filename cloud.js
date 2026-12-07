import {config} from './config.js';
let session;
try {session=JSON.parse(localStorage.getItem('xmas.session') || 'null');} catch {}
let authJob;
async function request(route, body, token) {
  const response = await fetch(config.url + route, {method:'POST',headers:{'Content-Type':'application/json',apikey:config.publishableKey,...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  const data = await response.json();
  if (!response.ok) throw Error(data.msg || data.message || '云端暂时不可用');
  return data;
}
async function captcha() {
  if (!config.turnstileSiteKey) throw Error('云端尚未完成安全配置，请先使用本地模式');
  // Never load a third-party script with any tree or credential in memory.
  // A separate sandboxed page returns only a one-use CAPTCHA token.
  return new Promise((resolve,reject)=>{
    const dialog=document.createElement('dialog'), frame=document.createElement('iframe');
    dialog.className='captcha'; frame.title='安全验证'; frame.src='./verify.html?sitekey='+encodeURIComponent(config.turnstileSiteKey); frame.sandbox='allow-scripts';
    const cancel=document.createElement('button');cancel.textContent='取消验证'; dialog.append(frame,cancel);document.body.append(dialog);dialog.showModal();
    const done=(err,token)=>{clearTimeout(timer);window.removeEventListener('message',onMessage);dialog.remove();err?reject(err):resolve(token);};
    const onMessage=e=>{if(e.source===frame.contentWindow && e.origin==='null' && typeof e.data?.captcha==='string')done(null,e.data.captcha);};
    window.addEventListener('message',onMessage); cancel.onclick=()=>done(Error('已取消验证'));dialog.oncancel=e=>{e.preventDefault();done(Error('已取消验证'));};
    const timer=setTimeout(()=>done(Error('验证超时，请重试')),180000);
  });
}
export async function authenticate() {
  if (session?.access_token && session.expires_at > Date.now()/1000+90) return session;
  if (authJob) return authJob;
  authJob=(async()=>{
    let next;
    if(session?.refresh_token) {
      try {next=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token});}
      catch {throw Error('登录已失效，请导出备份和管理凭证，再在隐私设置中重置登录');}
    } else next=await request('/auth/v1/signup',{data:{},gotrue_meta_security:{captcha_token:await captcha()}});
    session={...next,expires_at:Date.now()/1000+next.expires_in};
    localStorage.setItem('xmas.session',JSON.stringify(session)); return session;
  })();
  try {return await authJob;} finally {authJob=null;}
}
export async function api(op, p={}) {
  const s=await authenticate();
  const result=await request('/rest/v1/rpc/tree_api',{op,p},s.access_token);
  if (result?.error) throw Error(result.error);
  return result;
}
export function resetSession() {session=null;localStorage.removeItem('xmas.session');}
