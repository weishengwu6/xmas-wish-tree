import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {database} from './harness.mjs';
const root=resolve('.'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const server=createServer(async(req,res)=>{try{const f=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html')));if(!f.startsWith(root+String.fromCharCode(92))&&!f.startsWith(root+'/'))throw Error();res.setHeader('Content-Type',mime[extname(f)]||'application/octet-stream');res.end(await readFile(f));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/`;
await mkdir('test-results',{recursive:true});
const browser=await chromium.launch({...(process.platform==='win32'?{executablePath:process.env.PLAYWRIGHT_BROWSER_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'}:{}),headless:true});
const report=[];
try{
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))external.push(r.url());});
  await page.addInitScript(()=>localStorage.setItem('xmasTreeItems_v1',JSON.stringify([{id:'legacy',kind:'gift',theta:0,yNorm:.5,msg:'旧版礼物',color:'#e53935'}])));
  await page.goto(url);await page.waitForFunction(()=>!!window.xmasSecurity);
  assert.equal(await page.locator('#home').isVisible(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.evaluate(()=>window.treeBridge.get()[0].msg),'旧版礼物');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('xmasTreeItems_v1.original'))[0].msg),'旧版礼物');
  await page.screenshot({path:`test-results/home-${viewport.width}.png`,fullPage:true});
  await page.click('#closeHome');await page.click('#btnGift');
  const canvas=page.locator('#tree3d'),rect=await canvas.boundingBox();
  await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height*.5);
  await page.waitForSelector('#overlay.show');await page.fill('#dlgInput','<img src=x onerror=alert(1)> 圣诞愿望');await page.click('#dlgOk');
  assert.equal(await page.evaluate(()=>window.treeBridge.get().length),2);
  const musicBefore=await page.locator('#musicBtn').innerText();await page.click('#musicBtn');await page.waitForTimeout(100);assert.notEqual(await page.locator('#musicBtn').innerText(),musicBefore);await page.click('#musicBtn');
  // Canvas re-encoding, max size and photo placement.
  const jpeg=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=1600;c.height=1000;const ctx=c.getContext('2d');ctx.fillStyle='#d4af37';ctx.fillRect(0,0,c.width,c.height);return c.toDataURL('image/png').split(',')[1];});
  await page.locator('#fileInput').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from(jpeg,'base64')});
  await page.waitForFunction(()=>document.querySelector('#placeHint').textContent.includes('照片'));
  await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height*.45);await page.waitForSelector('#overlay.show');await page.fill('#dlgInput','照片说明');await page.click('#dlgOk');
  assert.equal(await page.evaluate(()=>window.treeBridge.get().filter(x=>x.kind==='photo').length),1);
  assert.ok(await page.evaluate(()=>atob(window.treeBridge.get().find(x=>x.kind==='photo').img.split(',')[1]).length<=102400));
  await page.screenshot({path:`test-results/tree-${viewport.width}.png`,fullPage:true});
  await page.click('#backup');await page.waitForSelector('#panel[open]');const key=await page.locator('#panelValue').inputValue();assert.equal(key.length,43);
  const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'下载备份文件',exact:true}).click();const download=await downloadPromise,backupPath=resolve(`test-results/backup-${viewport.width}.json`);await download.saveAs(backupPath);await page.click('#panelClose');
  await page.locator('#backupFile').setInputFiles(backupPath);await page.waitForSelector('#panel[open]');await page.fill('#panelValue',key);await page.getByRole('button',{name:'恢复为本地树',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('#panel').open);assert.equal(await page.evaluate(()=>window.treeBridge.get().length),3);
  await page.reload();await page.waitForFunction(()=>!!window.xmasSecurity);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('xmas.v2')).trees[0].items.length),3);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  report.push({viewport,checks:['home','no horizontal overflow','legacy migration','gift placement','photo re-encoding and placement','music','encrypted backup export and restore','local persistence','no third-party requests','no JS errors']});await context.close();
 }
 // Test isolation and token transport with a stub challenge, never production
 // Turnstile. A real provider challenge still requires staging acceptance.
 const challengeContext=await browser.newContext();let tokenSeen=false;
 await challengeContext.route('**/config.js',async route=>route.fulfill({contentType:'text/javascript',body:(await readFile('config.js','utf8')).replace("turnstileSiteKey: ''","turnstileSiteKey: 'fixture-site-key'")}));
 await challengeContext.route('https://challenges.cloudflare.com/**',route=>route.fulfill({contentType:'text/javascript',body:`window.turnstile={render:(selector,options)=>{let isolated=false;try{parent.localStorage.getItem('xmas.v2')}catch{isolated=true}options.callback(isolated?'sandbox-isolated':'unsafe-parent-access')}};`}));
 await challengeContext.route('https://goargvudunptbdesqqyi.supabase.co/**',route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  tokenSeen=route.request().postDataJSON().gotrue_meta_security?.captcha_token==='sandbox-isolated';
  return route.fulfill({status:400,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({msg:'Fixture completed'})});
 });
 const challengePage=await challengeContext.newPage();await challengePage.goto(url);await challengePage.click('#newCloud');await challengePage.waitForSelector('#panel[open]');assert.equal(tokenSeen,true);await challengeContext.close();
 report.push({captcha:['script loads only in sandbox','parent storage access denied','token relayed to Auth'],provider:'stub, not real Turnstile'});
 // Actual browser crypto + production PostgreSQL RPC, with only hosted Auth and
 // the HTTP transport substituted. This does NOT validate hosted Supabase Auth.
 const backend=await database(),requests=[],cloudErrors=[];let failSaves=false;
 const client=async()=>{
  const user=crypto.randomUUID(),context=await browser.newContext({viewport:{width:390,height:844}});
  await context.addInitScript(user=>localStorage.setItem('xmas.session',JSON.stringify({access_token:user,refresh_token:'fixture',expires_at:Date.now()/1000+3600})),user);
  await context.route('https://goargvudunptbdesqqyi.supabase.co/**',async route=>{
   const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
   const {op,p}=req.postDataJSON();requests.push({op,p});
   const body=failSaves&&op==='save'?{error:'offline fixture'}:await backend.call(user,op,p);
   await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
  });
  const page=await context.newPage();page.on('pageerror',e=>cloudErrors.push(e.message));await page.goto(url);await page.waitForFunction(()=>!!window.xmasSecurity);return {context,page};
 };
 try{
  const owner=await client(),viewer=await client(),editor=await client();
  await owner.page.click('#newCloud');await owner.page.waitForSelector('#panel[open]');
  const recoveryLink=await owner.page.locator('#panelValue').inputValue();assert.match(recoveryLink,/#tree=/);await owner.page.click('#panelClose');
  const share=async role=>{await owner.page.click('#shareTree');await owner.page.getByRole('button',{name:role==='view'?'生成只读链接':'生成编辑链接',exact:true}).click();await owner.page.waitForFunction(()=>document.querySelector('#panelValue').value.includes('invite='));const link=await owner.page.locator('#panelValue').inputValue();await owner.page.click('#panelClose');return link;};
  const viewLink=await share('view'),editLink=await share('edit');
  await viewer.page.goto(viewLink);await viewer.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('只读访问'));assert.equal(await viewer.page.locator('#btnGift').isDisabled(),true);assert.equal(new URL(viewer.page.url()).hash,'');
  await editor.page.goto(editLink);await editor.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('可共同编辑'));
  const addGift=async(page,msg)=>{await page.click('#btnGift');const r=await page.locator('#tree3d').boundingBox();await page.mouse.click(r.x+r.width*.5,r.y+r.height*.5);await page.waitForSelector('#overlay.show');await page.fill('#dlgInput',msg);await page.click('#dlgOk');};
  await addGift(editor.page,'共同的心愿');await editor.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent==='云端已同步');
  await owner.page.click('#syncNow');await owner.page.waitForFunction(()=>window.treeBridge.get().some(x=>x.msg==='共同的心愿'));
  // Revocation must invalidate a previously redeemed membership.
  await owner.page.click('#shareTree');await owner.page.getByRole('button',{name:'查看和撤销分享',exact:true}).click();await owner.page.getByRole('button',{name:/只读.*撤销/}).click();await owner.page.waitForFunction(()=>!document.querySelector('#panel').open);
  await viewer.page.click('#syncNow');await viewer.page.waitForSelector('#panel[open]');assert.match(await viewer.page.locator('#panelText').innerText(),/权限|撤销/);
  failSaves=true;await addGift(owner.page,'断网草稿');await owner.page.waitForSelector('#panel[open]');
  assert.equal(await owner.page.evaluate(()=>JSON.parse(localStorage.getItem('xmas.v2')).trees.find(t=>t.mode==='cloud').pending),true);
  failSaves=false;await owner.page.reload();await owner.page.waitForFunction(()=>!!window.xmasSecurity);await owner.page.locator('#myTrees button').filter({hasText:'云端'}).click();await owner.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent==='云端已同步');
  assert.equal(await owner.page.evaluate(()=>window.treeBridge.get().some(x=>x.msg==='断网草稿')),true);
  await owner.page.click('#shareTree');await owner.page.getByRole('button',{name:'查看和撤销分享',exact:true}).click();await owner.page.getByRole('button',{name:'撤销全部并更换钥匙',exact:true}).click();
  await owner.page.waitForFunction(()=>document.querySelector('#panelTitle').textContent==='钥匙与管理凭证已更换');
  const rotatedRecovery=await owner.page.locator('#panelValue').inputValue();assert.notEqual(rotatedRecovery,recoveryLink);await owner.page.click('#panelClose');
  const recovered=await client();await recovered.page.goto(rotatedRecovery);await recovered.page.waitForFunction(()=>document.querySelector('#panelTitle').textContent==='管理权限已恢复');
  assert.equal(await recovered.page.evaluate(()=>window.treeBridge.get().some(x=>x.msg==='断网草稿')),true);
  assert.notEqual(await recovered.page.locator('#panelValue').inputValue(),rotatedRecovery);
  await owner.page.click('#syncNow');await owner.page.waitForSelector('#panel[open]');assert.match(await owner.page.locator('#panelText').innerText(),/权限|撤销/);
  const key=await owner.page.evaluate(()=>JSON.parse(localStorage.getItem('xmas.v2')).trees.find(t=>t.mode==='cloud').key);
  assert.ok(!JSON.stringify(requests).includes(key));assert.ok(!JSON.stringify(requests).includes('共同的心愿'));assert.ok(!JSON.stringify(requests).includes('断网草稿'));assert.deepEqual(cloudErrors,[]);
  report.push({cloud:['create','viewer read-only','editor encrypted autosave','cross-context sync','revocation after redemption','offline draft survives reload','key rotation','recovery on another device','old owner access rejected','fragment cleared','no keys or plaintext sent'],transport:'local HTTP route + unchanged PostgreSQL schema, Auth fixture'});
  for(const c of [owner,viewer,editor,recovered])await c.context.close();
 }finally{await backend.db.close();}
 console.log(JSON.stringify(report,null,2));
}finally{await browser.close();server.close();}
