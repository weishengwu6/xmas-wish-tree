import {config} from './config.js?v=20261208-release';
let session;
try {session=JSON.parse(localStorage.getItem('xmas.session') || 'null');} catch {}
let authJob;
async function request(route, body, token) {
  const response = await fetch(config.url + route, {method:'POST',headers:{'Content-Type':'application/json',apikey:config.publishableKey,...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    const error = Error(response.ok ? '云端返回数据异常，请稍后重试' : `云端服务暂时不可用（${response.status}），请稍后重试`);
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    const message=data.msg || data.message || '云端暂时不可用';
    if(route==='/auth/v1/signup' && /(?:invalid|missing)-input-secret/.test(message)){
      throw Error('云端验证密钥无效或未配置。请在 Supabase 的 Attack Protection 中更新 Turnstile 的 Captcha secret，再重试。');
    }
    const error=Error(message);
    error.code=data.code;
    error.status=response.status;
    throw error;
  }
  return data;
}
async function captcha() {
  if (!config.turnstileSiteKey) throw Error('云端尚未完成安全配置，请先使用本地模式');
  const loopbackHosts=['localhost','127.0.0.1'];
  const localPreview=loopbackHosts.includes(location.hostname);
  const configured=new URL(config.verificationUrl);
  const verification=localPreview && !loopbackHosts.includes(configured.hostname)
    ? new URL(`http://${location.hostname}:4174/verify.html`)
    : configured;
  if(verification.origin===location.origin || !(verification.protocol==='https:' || (verification.protocol==='http:' && ['localhost','127.0.0.1'].includes(verification.hostname))))throw Error('安全验证页面必须使用独立的安全站点');
  verification.searchParams.set('sitekey',config.turnstileSiteKey);
  verification.searchParams.set('parentOrigin',location.origin);
  // Never load a third-party script with any tree or credential in memory.
  // A separate sandboxed page returns only a one-use CAPTCHA token.
  return new Promise((resolve,reject)=>{
    const dialog=document.createElement('dialog'), frame=document.createElement('iframe');
    dialog.className='modal-card captcha'; frame.title='安全验证'; frame.src=verification.href; frame.sandbox='allow-scripts allow-same-origin';
    const title=document.createElement('h2');
    title.id='captchaTitle';
    title.className='modal-title';
    title.textContent='安全验证';
    dialog.setAttribute('aria-labelledby',title.id);
    const cancel=document.createElement('button');
    cancel.className='modal-secondary';
    cancel.textContent='取消';
    dialog.append(title,frame,cancel);
    document.body.append(dialog);
    dialog.showModal();
    const done=(err,token)=>{clearTimeout(timer);window.removeEventListener('message',onMessage);dialog.remove();err?reject(err):resolve(token);};
    const onMessage=e=>{
      if(e.source!==frame.contentWindow || e.origin!==verification.origin)return;
      if(typeof e.data?.captcha==='string' && e.data.captcha.length>0 && e.data.captcha.length<=2048)done(null,e.data.captcha);
      else if(Number.isFinite(e.data?.verificationHeight)){
        const height=Math.min(280,Math.max(88,Math.ceil(e.data.verificationHeight)));
        frame.style.height=height+'px';
      }
    };
    window.addEventListener('message',onMessage); cancel.onclick=()=>done(Error('已取消验证'));dialog.oncancel=e=>{e.preventDefault();done(Error('已取消验证'));};
    const timer=setTimeout(()=>done(Error('验证超时，请重试')),180000);
  });
}
async function signInAnonymously(){
  const route='/auth/v1/signup';
  try {
    return await request(route,{data:{}});
  } catch(error) {
    // Supabase decides whether a CAPTCHA is required for new sign-ins.
    if(error.code!=='captcha_failed' && !/^captcha protection:/i.test(error.message))throw error;
    const token=await captcha();
    return request(route,{data:{},gotrue_meta_security:{captcha_token:token}});
  }
}
export async function authenticate() {
  if (session?.access_token && session.expires_at > Date.now()/1000+90) return session;
  if (authJob) return authJob;
  authJob=(async()=>{
    let next;
    if(session?.refresh_token) {
      try {next=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token});}
      catch(error) {
        if(error.status>=400 && error.status<500){
          resetSession();
          throw Error('云端登录已失效，已自动重置本机登录。请重试以重新登录；已有树可用管理链接或邀请链接重新打开。');
        }
        throw Error('无法刷新云端登录，请检查网络后重试');
      }
    } else next=await signInAnonymously();
    session={...next,expires_at:Date.now()/1000+next.expires_in};
    localStorage.setItem('xmas.session',JSON.stringify(session)); return session;
  })();
  try {return await authJob;} finally {authJob=null;}
}
export async function api(op, p={}) {
  const s=await authenticate();
  try {
    const result=await request('/rest/v1/rpc/tree_api',{op,p},s.access_token);
    if(result?.error)throw Error(result.error);
    return result;
  } catch(error) {
    // The rate-limit insert runs before any tree mutation. A missing Auth user
    // here means the cached identity can no longer be used.
    if(!error.message.includes('rates_user_id_fkey') || (error.code && error.code!=='23503'))throw error;
    if(session?.access_token===s.access_token){
      session=null;
      try {
        const stored=JSON.parse(localStorage.getItem('xmas.session')||'null');
        if(stored?.access_token===s.access_token)localStorage.removeItem('xmas.session');
      } catch {}
    }
    const expired=Error('此浏览器的云端登录已失效。请关闭提示后重试，完成安全验证即可重新登录。已有树可用管理凭证恢复，或用原邀请链接重新打开。');
    expired.code='STALE_CLOUD_SESSION';
    throw expired;
  }
}
export function resetSession() {session=null;localStorage.removeItem('xmas.session');}
