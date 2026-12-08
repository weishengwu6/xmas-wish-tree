import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {database} from './harness.mjs';
import {verificationServer} from '../scripts/verify-server.mjs';
import {config} from '../config.js';
const supabaseRoute=`${config.url}/**`;
const verificationHost=verificationServer();await new Promise(r=>verificationHost.listen(0,'127.0.0.1',r));
const verificationOrigin=`http://127.0.0.1:${verificationHost.address().port}`;
const root=resolve('.'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const server=createServer(async(req,res)=>{try{const f=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html')));if(!f.startsWith(root+String.fromCharCode(92))&&!f.startsWith(root+'/'))throw Error();res.setHeader('Content-Type',mime[extname(f)]||'application/octet-stream');let body=await readFile(f);if(extname(f)==='.html')body=body.toString().replace('http://127.0.0.1:4174',verificationOrigin);if(f.endsWith('config.js'))body=body.toString().replace(/verificationUrl:\s*'[^']*'/,`verificationUrl: '${verificationOrigin}/verify.html'`);res.end(body);}catch{res.statusCode=404;res.end();}});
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
  await page.locator('#myTrees .open-tree').click();await page.click('#btnGift');
  assert.deepEqual(await page.locator('.tree-actions button').allTextContents(),['主页','保存','分享']);
  const greetingBounds=await page.locator('.greeting').boundingBox();
  const actionBounds=await page.locator('.tree-actions').boundingBox();
  assert.ok(actionBounds.y>=greetingBounds.y+greetingBounds.height);
  assert.ok(actionBounds.y+actionBounds.height<=viewport.height);
  async function checkPlacementHint(text){
   const hint=page.locator('#placeHint');
   assert.equal(await hint.innerText(),text);
   assert.equal(await hint.isVisible(),true);
   const hintBounds=await hint.boundingBox();
   const bounds=await page.locator('.tree-actions').boundingBox();
   assert.ok(hintBounds.y>=bounds.y+bounds.height);
   assert.ok(hintBounds.height<=36 && hintBounds.y+hintBounds.height<=viewport.height);
  }
  await checkPlacementHint('点树上想挂礼物的位置');
  await page.click('#btnManage');
  await checkPlacementHint('点选要删除的挂件，再确认删除');
  await page.screenshot({path:`test-results/placement-${viewport.width}.png`});
  await page.click('#btnGift');
  const canvas=page.locator('#tree3d'),rect=await canvas.boundingBox();
  await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height*.5);
  await page.waitForSelector('#overlay[open]');
  await page.fill('#dlgInput','取消后不应挂上');
  await page.click('#dlgCancel');
  await page.waitForSelector('#overlay[open]',{state:'hidden'});
  assert.equal(await page.locator('#btnGift').evaluate(el=>el.classList.contains('active')),false);
  assert.equal(await page.evaluate(()=>window.treeBridge.get().length),1);
  await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height*.24);
  assert.equal(await page.locator('#overlay').evaluate(el=>el.open),false);
  await page.click('#btnGift');
  await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height*.5);
  await page.waitForSelector('#overlay.show');await page.fill('#dlgInput','<img src=x onerror=alert(1)> 圣诞愿望');await page.click('#dlgOk');
  assert.equal(await page.evaluate(()=>window.treeBridge.get().length),2);
  const musicBefore=await page.locator('#musicBtn').innerText();await page.click('#musicBtn');await page.waitForTimeout(100);assert.notEqual(await page.locator('#musicBtn').innerText(),musicBefore);await page.click('#musicBtn');await page.waitForTimeout(60);assert.equal(await page.locator('#musicBtn').innerText(),musicBefore);await page.mouse.click(12,viewport.height-12);await page.waitForTimeout(60);assert.equal(await page.locator('#musicBtn').innerText(),musicBefore);
  // Canvas re-encoding, max size and photo placement.
  const jpeg=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=1600;c.height=1000;const ctx=c.getContext('2d');ctx.fillStyle='#d4af37';ctx.fillRect(0,0,c.width,c.height);return c.toDataURL('image/png').split(',')[1];});
  await page.locator('#fileInput').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from(jpeg,'base64')});
  await page.waitForFunction(()=>document.querySelector('#placeHint').textContent.includes('照片'));
  await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height*.45);await page.waitForSelector('#overlay.show');await page.fill('#dlgInput','照片说明');await page.click('#dlgOk');
  assert.equal(await page.evaluate(()=>window.treeBridge.get().filter(x=>x.kind==='photo').length),1);
  assert.ok(await page.evaluate(()=>atob(window.treeBridge.get().find(x=>x.kind==='photo').img.split(',')[1]).length<=102400));
  await page.screenshot({path:`test-results/tree-${viewport.width}.png`,fullPage:true});
  await page.evaluate(()=>openLightbox(window.treeBridge.get().find(item=>item.kind==='photo')));
  await page.waitForSelector('#lightbox[open]');
  await page.screenshot({path:`test-results/photo-dialog-${viewport.width}.png`});
  await page.keyboard.press('Escape');
  await page.waitForSelector('#lightbox[open]',{state:'hidden'});
  await page.reload();await page.waitForFunction(()=>!!window.xmasSecurity);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('xmas.v2')).trees[0].items.length),3);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  report.push({viewport,checks:['home','no horizontal overflow','legacy migration','gift placement','photo re-encoding and placement','music','photo preview closes with Escape','local persistence','no third-party requests','no JS errors']});await context.close();
 }
 // Test isolation and token transport with a stub challenge, never production
 // Turnstile. A real provider challenge still requires staging acceptance.
 const challengeContext=await browser.newContext();let tokenSeen=false,captchaRequired=true,widgetRequests=0;
 await challengeContext.route('**/config.js?v=*',async route=>route.fulfill({contentType:'text/javascript',body:(await readFile('config.js','utf8')).replace(/turnstileSiteKey:\s*'[^']*'/,"turnstileSiteKey: 'fixture-site-key'").replace(/verificationUrl:\s*'[^']*'/,`verificationUrl: '${verificationOrigin}/verify.html'`)}));
 await challengeContext.route('https://challenges.cloudflare.com/**',route=>{
  widgetRequests++;
  return route.fulfill({contentType:'text/javascript',body:`window.turnstile={render:(selector,options)=>{let isolated=false;try{parent.localStorage.getItem('xmas.v2')}catch{isolated=true}options.callback(isolated?'sandbox-isolated':'unsafe-parent-access')}};`});
 });
 await challengeContext.route(supabaseRoute,route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  const headers={'access-control-allow-origin':'*'};
  if(route.request().url().endsWith('/rpc/tree_api')){
   return route.fulfill({status:200,headers,json:{revision:0}});
  }
  const token=route.request().postDataJSON().gotrue_meta_security?.captcha_token;
  if(!captchaRequired){
   assert.equal(token,undefined);
   return route.fulfill({status:200,headers,json:{access_token:'fixture',refresh_token:'fixture',expires_in:3600}});
  }
  if(!token)return route.fulfill({status:400,headers,json:{code:'captcha_failed',msg:'captcha protection: captcha verification process failed'}});
  tokenSeen=token==='sandbox-isolated';
  return route.fulfill({status:400,headers,json:{code:'captcha_failed',msg:'captcha protection: request disallowed (invalid-input-secret)'}});
 });
 const challengePage=await challengeContext.newPage();await challengePage.goto(url);await challengePage.click('#newCloud');
 assert.equal(tokenSeen,false);
 await challengePage.click('#syncNow');await challengePage.waitForSelector('#panel[open]');assert.equal(tokenSeen,true);
 assert.match(await challengePage.locator('#panelText').innerText(),/云端验证密钥无效或未配置/);
 captchaRequired=false;
 const previousWidgetRequests=widgetRequests;
 await challengePage.click('#panelClose');
 await challengePage.click('#syncNow');
 await challengePage.waitForFunction(()=>document.querySelector('#syncStatus').textContent==='云端已保存');
 assert.equal(widgetRequests,previousWidgetRequests);
 await challengeContext.close();
 report.push({captcha:['skipped when disabled in Auth','script loads only in sandbox when required','parent storage access denied','token relayed to Auth'],provider:'stub, not real Turnstile'});
 // Actual browser crypto + production PostgreSQL RPC, with only hosted Auth and
 // the HTTP transport substituted. This does NOT validate hosted Supabase Auth.
 const backend=await database(),requests=[],cloudErrors=[];let failSaves=false;
 const client=async({expired=false}={})=>{
  const user=crypto.randomUUID(),context=await browser.newContext({viewport:{width:390,height:844}});
  await context.addInitScript(user=>localStorage.setItem('xmas.session',JSON.stringify({access_token:user,refresh_token:'fixture',expires_at:Date.now()/1000+3600})),user);
  await context.route(supabaseRoute,async route=>{
   const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
   const {op,p}=req.postDataJSON();requests.push({op,p});
   if(expired)return route.fulfill({
    status:409,contentType:'application/json',headers:{'access-control-allow-origin':'*'},
    body:JSON.stringify({code:'23503',message:'insert or update on table "rates" violates foreign key constraint "rates_user_id_fkey"'}),
   });
   const body=failSaves&&op==='save'?{error:'offline fixture'}:await backend.call(user,op,p);
   await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
  });
  const page=await context.newPage();page.on('pageerror',e=>cloudErrors.push(e.message));await page.goto(url);await page.waitForFunction(()=>!!window.xmasSecurity);return {context,page};
 };
 try{
  const stale=await client({expired:true});
  await stale.page.click('#newCloud');
  await stale.page.click('#syncNow');
  await stale.page.waitForSelector('#panel[open]');
  assert.match(await stale.page.locator('#panelText').innerText(),/云端登录已失效/);
  assert.equal(await stale.page.evaluate(()=>localStorage.getItem('xmas.session')),null);
  assert.deepEqual(await stale.page.evaluate(()=>JSON.parse(localStorage.getItem('xmas.v2')).trees.map(t=>t.mode)),['draft']);
  await stale.context.close();
  const owner=await client(),viewer=await client(),editor=await client();
  const addGift=async(page,msg,photo)=>{
   await page.click('#btnGift');
   const r=await page.locator('#tree3d').boundingBox();
   await page.mouse.click(r.x+r.width*.5,r.y+r.height*.5);
   await page.waitForSelector('#overlay.show');
   await page.fill('#dlgInput',msg);
   if(photo){
    await page.locator('#giftPhotoInput').setInputFiles({name:'gift.png',mimeType:'image/png',buffer:photo});
    await page.waitForSelector('#giftPhotoPreview',{state:'visible'});
   }
   await page.click('#dlgOk');
  };
  const beforeDraft=requests.length;
  await owner.page.click('#newCloud');await owner.page.waitForFunction(()=>document.querySelector('#home').hidden);
  assert.equal(await owner.page.locator('#panel').evaluate(el=>el.open),false);
  await addGift(owner.page,'新建草稿的愿望');
  await owner.page.reload();
  await owner.page.locator('#myTrees .open-tree').filter({hasText:'草稿'}).click();
  assert.ok(await owner.page.evaluate(()=>window.treeBridge.get().some(x=>x.msg==='新建草稿的愿望')));
  assert.equal(requests.length,beforeDraft);
  assert.equal((await backend.db.query('select count(*)::int n from public.trees')).rows[0].n,0);
  await owner.page.click('#syncNow');
  await owner.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent==='云端已保存');
  assert.equal((await backend.db.query('select count(*)::int n from public.trees')).rows[0].n,1);
  await owner.context.grantPermissions(['clipboard-read','clipboard-write'],{origin:url});
  const share=async role=>{
   await owner.page.click('#shareTree');
   assert.deepEqual(await owner.page.locator('#panelActions button').allTextContents(),['只读','可编辑']);
   await owner.page.getByRole('button',{name:role==='view'?'只读':'可编辑',exact:true}).click();
   await owner.page.waitForFunction(()=>document.querySelector('#panelValue').value.includes('invite='));
   const link=await owner.page.locator('#panelValue').inputValue();
   if(role==='view'){
    await owner.page.waitForFunction(()=>document.querySelector('#panelText').textContent.includes('已自动复制'));
    assert.equal(await owner.page.evaluate(()=>navigator.clipboard.readText()),link);
   } else {
    await owner.page.waitForFunction(()=>document.querySelector('#panelText').textContent.includes('自动复制未成功'));
    await owner.page.getByRole('button',{name:'复制链接',exact:true}).click();
    await owner.page.waitForFunction(()=>document.querySelector('#panelText').textContent.startsWith('链接已复制'));
    assert.equal(await owner.page.evaluate(()=>navigator.clipboard.readText()),link);
   }
   await owner.page.click('#panelClose');
   return link;
  };
  const viewLink=await share('view');
  await owner.page.evaluate(()=>{
   const clipboard=navigator.clipboard;
   const writeText=clipboard.writeText.bind(clipboard);
   let attempts=0;
   clipboard.write=()=>Promise.reject(new DOMException('Permission denied','NotAllowedError'));
   clipboard.writeText=value=>++attempts===1
    ? Promise.reject(new DOMException('Permission denied','NotAllowedError'))
    : writeText(value);
  });
  const editLink=await share('edit');
  await viewer.page.goto(viewLink);await viewer.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('只读访问'));assert.equal(await viewer.page.locator('#btnGift').isDisabled(),true);assert.equal(new URL(viewer.page.url()).hash,'');
  await editor.page.goto(editLink);await editor.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('可共同编辑'));
  const photoBytes=Buffer.from(await editor.page.evaluate(()=>document.createElement('canvas').toDataURL('image/png').split(',')[1]),'base64');
  await editor.page.locator('#fileInput').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:photoBytes});
  await editor.page.waitForFunction(()=>document.querySelector('#placeHint').textContent.includes('照片'));
  const refreshed=editor.page.waitForResponse(r=>r.url().includes('/rpc/tree_api')&&r.request().postDataJSON().op==='get');
  await editor.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await refreshed;
  await editor.page.waitForFunction(()=>document.querySelector('#btnPhoto').classList.contains('active'));
  const treeBounds=await editor.page.locator('#tree3d').boundingBox();
  await editor.page.mouse.click(treeBounds.x+treeBounds.width*.5,treeBounds.y+treeBounds.height*.45);
  await editor.page.waitForSelector('#overlay.show');
  await editor.page.click('#dlgOk');
  assert.match(await editor.page.locator('#syncStatus').innerText(),/点击「保存」上传/);
  const beforeEdits=requests.filter(x=>x.op==='save').length;
  await editor.page.evaluate(()=>{dispatchEvent(new Event('online'));dispatchEvent(new Event('focus'));});
  assert.equal(requests.filter(x=>x.op==='save').length,beforeEdits);
  await editor.page.click('#syncNow');
  await editor.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent==='云端已同步');
  assert.equal(await editor.page.evaluate(()=>window.treeBridge.get().filter(x=>x.kind==='photo').length),1);
  assert.equal(await editor.page.locator('#btnManage').getAttribute('id'),'btnManage');
  assert.match(await editor.page.locator('#btnManage').innerText(),/🗑️.*删除挂件/);
  await addGift(editor.page,'共同的心愿',photoBytes);await editor.page.click('#syncNow');await editor.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent==='云端已同步');
  await owner.page.click('#syncNow');await owner.page.waitForFunction(()=>window.treeBridge.get().some(x=>x.msg==='共同的心愿'));
  await owner.page.evaluate(()=>openGift(window.treeBridge.get().find(x=>x.msg==='共同的心愿')));
  await owner.page.waitForSelector('#dlgGiftImage',{state:'visible'});
  assert.match(await owner.page.locator('#dlgGiftImage').getAttribute('src'),/^data:image\/jpeg;base64,/);
  await owner.page.click('#dlgOk');
  failSaves=true;await addGift(owner.page,'断网草稿');await owner.page.click('#syncNow');await owner.page.waitForSelector('#panel[open]');
  assert.equal(await owner.page.evaluate(()=>JSON.parse(localStorage.getItem('xmas.v2')).trees.find(t=>t.mode==='cloud').pending),true);
  failSaves=false;await owner.page.reload();await owner.page.waitForFunction(()=>!!window.xmasSecurity);await owner.page.locator('#myTrees .open-tree').filter({hasText:'云端'}).click();
  await owner.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('点击「保存」上传'));
  await owner.page.click('#syncNow');await owner.page.waitForFunction(()=>document.querySelector('#syncStatus').textContent==='云端已同步');
  assert.equal(await owner.page.evaluate(()=>window.treeBridge.get().some(x=>x.msg==='断网草稿')),true);
  const key=await owner.page.evaluate(()=>JSON.parse(localStorage.getItem('xmas.v2')).trees.find(t=>t.mode==='cloud').key);
  assert.ok(!JSON.stringify(requests).includes(key));assert.ok(!JSON.stringify(requests).includes('共同的心愿'));assert.ok(!JSON.stringify(requests).includes('断网草稿'));assert.deepEqual(cloudErrors,[]);
  report.push({cloud:['no cloud requests before first save','draft survives reload','viewer read-only','editor uploads on explicit save','cross-context sync','share modal has exactly two options','offline draft survives reload','fragment cleared','no keys or plaintext sent'],transport:'local HTTP route + unchanged PostgreSQL schema, Auth fixture'});
  await viewer.page.click('#goHome');
  assert.equal(await viewer.page.locator('#myTrees .remove-tree').count(),0);
  assert.equal(await viewer.page.locator('#myTrees .forget-tree').count(),1);
  // A stale owner label must never grant deletion. The server denial should
  // instead offer to remove only this browser's record.
  await viewer.page.evaluate(()=>{
    const vault=JSON.parse(localStorage.getItem('xmas.v2'));
    vault.trees[0].role='owner';
    localStorage.setItem('xmas.v2',JSON.stringify(vault));
  });
  await viewer.page.reload();
  await viewer.page.locator('#myTrees .remove-tree').click();
  await viewer.page.getByRole('button',{name:'确认删除',exact:true}).click();
  await viewer.page.getByRole('button',{name:'确认移除',exact:true}).click();
  await viewer.page.waitForFunction(()=>document.querySelector('#myTrees').textContent.includes('还没有圣诞树'));
  assert.equal((await backend.db.query('select count(*)::int n from public.trees')).rows[0].n,1);
  await owner.page.click('#goHome');
  await owner.page.locator('#myTrees .remove-tree').click();
  await owner.page.getByRole('button',{name:'确认删除',exact:true}).click();
  await owner.page.waitForFunction(()=>document.querySelector('#myTrees').textContent.includes('还没有圣诞树'));
  assert.equal((await backend.db.query('select count(*)::int n from public.trees')).rows[0].n,0);
  report.push({treeList:['guest can remove a local record','stale owner label cannot delete the cloud tree','actual owner can delete the cloud tree']});
  for(const c of [owner,viewer,editor])await c.context.close();
 }finally{await backend.db.close();}
 console.log(JSON.stringify(report,null,2));
}finally{await browser.close();server.close();verificationHost.close();}
