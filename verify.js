(() => {
 const params=new URLSearchParams(location.search),sitekey=params.get('sitekey'),parentOrigin=params.get('parentOrigin');
 const status=document.getElementById('verificationStatus');let watchdog;
 const fail=text=>{clearTimeout(watchdog);status.dataset.error='';status.textContent=text;};
 if(parent===window || !sitekey || !parentOrigin){fail('请从圣诞树首页点击「新建树」或「打开树」进入验证。');return;}
 try {
  const parentUrl=new URL(parentOrigin);
  const loopbackHosts=['localhost','127.0.0.1'];
  const localPreview=loopbackHosts.includes(location.hostname)
    && loopbackHosts.includes(parentUrl.hostname) && parentUrl.protocol==='http:';
  if(parentUrl.origin!==parentOrigin || parentOrigin===location.origin
    || (!localPreview && parentOrigin!=='https://weishengwu6.github.io'))throw Error();
 }
 catch{fail('验证页面配置不正确，请返回首页重试。');return;}
 const content=document.getElementById('verificationContent');
 const reportHeight=()=>parent.postMessage({verificationHeight:content.offsetHeight},parentOrigin);
 if(window.ResizeObserver)new ResizeObserver(reportHeight).observe(content);
 const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
 script.onerror=()=>fail('验证码未能加载，请检查网络后取消并重试。');
 script.onload=()=>{
  try{window.turnstile.render('#challenge',{
   sitekey,
   theme:'dark',
   size:document.documentElement.clientWidth<300?'compact':'normal',
   callback:captcha=>{clearTimeout(watchdog);status.textContent='验证成功，正在返回圣诞树…';parent.postMessage({captcha},parentOrigin);},
   'error-callback':code=>{fail(code==='110200'?'当前地址未获授权。请在 Cloudflare 小组件的 Hostname Management 中添加当前主机名（本地为 127.0.0.1 或 localhost），再重试。':`安全验证失败（${String(code).replace(/[^0-9]/g,'').slice(0,12)}），请取消后重试。`);return true;},
   'expired-callback':()=>fail('验证已过期，请取消后重试。'),
   'timeout-callback':()=>fail('验证超时，请取消后重试。'),
   'unsupported-callback':()=>fail('当前浏览器无法完成验证，请用系统 Safari 或 Chrome 打开。'),
  });if(!status.hasAttribute('data-error') && status.textContent==='正在加载验证，请稍候…')status.textContent='请完成下方验证';reportHeight();}
  catch{fail('无法启动验证组件，请取消后重试。');}
 };
 watchdog=setTimeout(()=>fail('验证尚未完成。请检查网络，或使用系统浏览器打开后重试。'),30000);
 document.head.append(script);
})();
