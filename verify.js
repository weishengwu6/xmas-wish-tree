const sitekey=new URLSearchParams(location.search).get('sitekey');
const script=document.createElement('script');
script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
script.onload=()=>window.turnstile.render('#challenge',{sitekey,callback:captcha=>parent.postMessage({captcha},'*')});
document.head.append(script);
