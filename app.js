import {randomSecret,seal,open,pack,unpack,validateItems,compressPhoto} from './crypto.js';
import {api,authenticate,resetSession} from './cloud.js';
import {merge} from './merge.js';
const $=id=>document.getElementById(id), enc=new TextEncoder(),dec=new TextDecoder();
let vault;try{vault=JSON.parse(localStorage.getItem('xmas.v2')||'{"trees":[]}');}catch{vault={trees:[]};}
let active=null, base=[], dirty=false, saving=false, timer, generation=0, cache=null;
const fragment=location.hash;history.replaceState(null,'',location.pathname+location.search);
function persist(){localStorage.setItem('xmas.v2',JSON.stringify(vault));}
function status(s){$('syncStatus').textContent=s;}
function message(s){return panel('温馨提示',s);}
function panel(title,text,{input=null,actions=[]}={}){
  $('panelTitle').textContent=title;$('panelText').textContent=text;$('panelValue').hidden=input===null;$('panelValue').value=input||'';
  $('panelActions').replaceChildren();
  for(const [label,fn,danger] of actions){const b=document.createElement('button');b.textContent=label;if(danger)b.className='danger';b.onclick=()=>run(fn);$('panelActions').append(b);}
  if(!$('panel').open)$('panel').showModal();
}
const run=fn=>Promise.resolve().then(fn).catch(e=>{status('操作未完成；本机草稿仍保留');message(e.message||'操作失败，请稍后重试');});
function download(name,object){const u=URL.createObjectURL(new Blob([JSON.stringify(object)],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);}
function setItems(items){window.treeBridge.set(items);}
function currentItems(){return window.treeBridge.get();}
async function decryptRemote(t,remote){
  if(t.rotation){
    try{const items=await unpack(t.rotation.key,t.id,remote.payload);t.key=t.rotation.key;t.recovery=t.rotation.recovery;delete t.rotation;persist();return items;}catch{}
  }
  return unpack(t.key,t.id,remote.payload);
}
function writable(){return !active || active.mode==='local'||['owner','edit'].includes(active.role);}
function controls(){for(const id of ['btnGift','btnPhoto','btnManage','btnImport'])$(id).disabled=!writable()||saving;}
function list(){
  $('myTrees').replaceChildren();
  for(const tree of vault.trees){const b=document.createElement('button');b.textContent=`${tree.mode==='local'?'🌲 本地':'☁ 云端'} · ${tree.name||'我的圣诞树'} · ${tree.id.slice(0,6)}`;b.onclick=()=>run(()=>activate(tree));$('myTrees').append(b);}
}
async function activate(tree){
  if(dirty && active?.mode==='cloud')throw Error('当前树有未同步修改。请先同步、导出或保留为本地树。');
  generation++;active=tree;dirty=!!tree.pending;cache=null;base=structuredClone(tree.base||tree.items||[]);setItems(tree.items||[]);controls();$('home').hidden=true;
  status(tree.mode==='local'?'仅保存在这台设备 · 可导出加密备份':'正在确认云端权限…');
  if(tree.mode==='cloud'){
    active.role='view';controls();
    if(dirty){const remote=await api('get',{id:tree.id});tree.role=remote.role;controls();await save();}
    else await refresh();
  }
}
function newLocal(items=[]){const t={id:crypto.randomUUID(),name:'我的圣诞树',mode:'local',items:structuredClone(items)};vault.trees.push(t);persist();return t;}
function localMode(){
  if(saving)throw Error('正在保存，请稍候');
  const t=newLocal(currentItems());dirty=false;return activate(t);
}
async function refresh(){
  if(!active||active.mode!=='cloud')return;
  if(dirty)throw Error('你有未同步修改。请先同步；遇到冲突可选择保存本地副本。');
  const t=active,g=generation;const remote=await api('get',{id:t.id});
  const items=await decryptRemote(t,remote);
  if(g!==generation||dirty||saving)return;
  t.role=remote.role;t.revision=remote.revision;t.items=items;t.pending=false;base=structuredClone(items);t.base=base;setItems(items);persist();controls();status('云端已同步 · '+({owner:'管理者',edit:'可共同编辑',view:'只读访问'}[t.role]));
}
function link(t,kind,token,key=t.key){const f=new URLSearchParams({tree:t.id,key,[kind]:token});return location.origin+location.pathname+'#'+f;}
async function createCloud(){
  if(saving)throw Error('正在保存，请稍候');
  if(active?.mode==='cloud'&&dirty)throw Error('请先处理当前树的未同步修改');
  await authenticate();
  const original=currentItems(), normalized=await Promise.all(original.map(async x=>{
    if(x.kind!=='photo')return x;
    if(!/^data:image\/(jpeg|png|webp);base64,/.test(x.img))throw Error('旧照片格式不支持，请在本地重新选择');
    const photo=await compressPhoto(await (await fetch(x.img)).blob());return {...x,img:photo.dataUrl,ar:photo.ar};
  }));
  const items=validateItems(normalized),id=crypto.randomUUID(),key=randomSecret(),recovery=randomSecret();
  const packed=await pack(key,id,items);
  const t={id,key,recovery,mode:'cloud',role:'owner',revision:0,name:'我的圣诞树',items};
  vault.trees.push(t);persist();
  await api('create',{id,recovery,payload:packed.wire});
  dirty=false;await activate(t);
  panel('请保存管理凭证','将下方凭证单独保存到安全的密码管理器。它同时包含管理权限和解密钥匙，任何拿到它的人都能接管这棵树。丢失后无法找回。',{input:link(t,'recover',recovery)});
}
async function save(){
  clearTimeout(timer);if(!dirty||saving||active?.mode!=='cloud')return;
  if(!writable())throw Error('你只有查看权限，草稿可另存到本地');
  saving=true;controls();const t=active,g=generation;let items=structuredClone(currentItems());
  try{
    status('正在加密并保存…');const remote=await api('get',{id:t.id});
    if(remote.revision!==t.revision){
      // Three-way merge is performed by stable item IDs. Same-item edits never silently win.
      const theirs=await decryptRemote(t,remote),merged=merge(base,items,theirs);
      if(merged.conflicts.length){panel('两台设备修改了同一个挂件','为避免覆盖，自动保存已暂停。请先保存本地副本，再获取云端版本。',{actions:[['保留本地副本并打开',()=>{dirty=false;return activate(newLocal(items));}],['放弃本次修改并获取云端',()=>{dirty=false;return refresh();},true]]});return;}
      if(g!==generation)return;validateItems(merged.items);items=merged.items;setItems(items);t.items=items;base=theirs;t.base=theirs;t.revision=remote.revision;dirty=true;persist();
    }
    const packed=await pack(t.key,t.id,items,cache),result=await api('save',{id:t.id,revision:t.revision,payload:packed.wire});
    if(g!==generation)return;t.revision=result.revision;base=items;cache=packed.cache;
    dirty=JSON.stringify(currentItems())!==JSON.stringify(items);t.pending=dirty;t.base=base;persist();status(dirty?'还有新修改，等待保存':'云端已同步');
  }catch(e){status('尚未同步：'+e.message+' · 本机草稿已保留');throw e;}
  finally{saving=false;controls();if(dirty && g===generation && !$('panel').open)timer=setTimeout(()=>run(save),8000);}
}
async function invite(role){
  if(active?.role!=='owner')throw Error('只有管理者可以邀请');
  const token=randomSecret();await api('share',{id:active.id,token,role});
  panel(role==='view'?'只读分享':'共同编辑邀请','仅发送给信任的人。链接包含解密钥匙；对方可保存其中的内容。30 天后到期，可提前撤销。',{input:link(active,'invite',token)});
}
async function revoke(){
  if(active?.role!=='owner')throw Error('只有管理者可撤销分享');
  const grants=await api('shares',{id:active.id});
  panel('管理分享','撤销后，相关访客不能再读取或修改云端数据。已下载内容无法收回。',{actions:[...grants.map(x=>[`${x.role==='view'?'只读':'编辑'} · ${new Date(x.created_at).toLocaleDateString()} · 撤销`,async()=>{await api('revoke',{id:active.id,share:x.id});$('panel').close();status('分享已撤销');}]),['撤销全部并更换钥匙',rotate,true]]});
}
async function rotate(){
  if(dirty||saving)throw Error('请先完成同步再更换钥匙');
  const key=randomSecret(),recovery=randomSecret(),packed=await pack(key,active.id,currentItems());
  active.rotation={key,recovery};persist();
  await api('rotate',{id:active.id,revision:active.revision,payload:packed.wire,recovery});
  active.key=key;active.recovery=recovery;delete active.rotation;active.revision++;cache=null;persist();
  panel('钥匙与管理凭证已更换','所有旧分享和旧管理凭证均已失效。请保存新凭证，并在其他设备重新打开。已下载的内容无法收回。',{input:link(active,'recover',recovery)});
}
async function backup(){const key=randomSecret(),box=await seal(key,enc.encode(JSON.stringify({version:2,items:validateItems(currentItems())})),'xmas:backup:2');
  panel('保存加密备份','先单独保存下方备份钥匙，再下载文件。文件不包含管理权限。钥匙丢失后无法恢复。',{input:key,actions:[['下载备份文件',()=>download('christmas-encrypted-backup.json',{version:2,box})]]});}
async function restoreFile(file){if(!file||file.size>3*1024*1024)throw Error('请选择 3 MB 以内的备份');const data=JSON.parse(await file.text());
  if(data.version!==2||!data.box)throw Error('这不是加密备份；旧版 JSON 请在本地树使用「导入树」');
  panel('恢复加密备份','粘贴与文件分开保存的备份钥匙。恢复后会创建新的本地树。',{input:'',actions:[['恢复为本地树',async()=>{const payload=JSON.parse(dec.decode(await open($('panelValue').value.trim(),data.box,'xmas:backup:2')));const items=validateItems(payload.items);dirty=false;await activate(newLocal(items));$('panel').close();}]]});}
async function openLink(value){const u=new URL(value),f=new URLSearchParams(u.hash.slice(1)),id=f.get('tree'),key=f.get('key');
  if(!/^[0-9a-f-]{36}$/i.test(id||'')||!key||! /^[A-Za-z0-9_-]{43}$/.test(key))throw Error('链接不完整，请确认包含 # 后面的内容');
  if(dirty)throw Error('请先保存当前修改');
  let recovery=f.get('recover');
  // Keep the new recovery token locally before consuming the old token. A network
  // interruption must not lose the only management credential.
  const token=f.get('invite')||recovery;if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))throw Error('缺少访问凭证');
  if(recovery){const next=randomSecret();localStorage.setItem('xmas.recovery.pending',JSON.stringify({id,key,old:recovery,next}));await api('recover',{id,token:recovery,next});recovery=next;}
  else await api('join',{id,token});
  const remote=await api('get',{id});const items=await unpack(key,id,remote.payload);
  let t=vault.trees.find(t=>t.id===id);if(!t){t={id};vault.trees.push(t);}Object.assign(t,{mode:'cloud',key,recovery,role:remote.role,revision:remote.revision,items});persist();$('panel').close();await activate(t);
  if(recovery){localStorage.removeItem('xmas.recovery.pending');panel('管理权限已恢复','旧管理凭证已经失效。请立即保存下方新凭证。',{input:link(t,'recover',recovery)});}
}
function privacy(){panel('隐私与帮助','本地模式仅保存在当前浏览器。云端内容在这台设备加密后上传；我们能看到树编号、身份编号、访问关系、密文长度和时间，无法直接阅读照片和文字。\n\n分享与管理链接都是秘密，请勿公开。拿到链接的人能保存内容；撤销无法收回已下载的副本。管理凭证丢失且设备数据被清理后无法恢复。网站代码遭到篡改、设备感染或浏览器扩展不安全时，加密不能保护正在查看的内容。\n\n云端验证使用 Cloudflare Turnstile，Supabase 提供托管服务。无广告或访问分析。请勿上传违法或他人的敏感照片。详见仓库 PRIVACY.md 和 SECURITY.md。',{actions:[['重置本机登录',()=>{resetSession();status('登录已重置；请使用管理凭证恢复身份');}]]});}
function setup(){
  $('panelClose').onclick=()=>$('panel').close();
  $('goHome').onclick=()=>{list();$('home').hidden=false;};$('closeHome').onclick=()=>$('home').hidden=true;
  $('newLocal').onclick=()=>run(()=>{if(dirty)throw Error('请先处理未同步修改');return activate(newLocal());});
  $('newCloud').onclick=()=>run(createCloud);$('toCloud').onclick=()=>run(createCloud);$('toLocal').onclick=()=>run(localMode);
  $('joinTree').onclick=()=>panel('打开分享或管理链接','粘贴完整链接。链接只在本机解析，解密钥匙不会发送给服务器。',{input:'',actions:[['打开',()=>openLink($('panelValue').value.trim())]]});
  $('syncNow').onclick=()=>run(()=>dirty?save():refresh());$('shareTree').onclick=()=>panel('分享圣诞树','只读好友可以查看；共同编辑者可以添加或删除挂件。',{actions:[['生成只读链接',()=>invite('view')],['生成编辑链接',()=>invite('edit')],['查看和撤销分享',revoke]]});
  $('credentials').onclick=()=>{if(!active?.recovery)return message('此设备没有管理凭证。请使用之前单独保存的管理链接恢复。');panel('管理与恢复凭证','此链接可接管并解密整棵树，请单独安全保存。不要发送给访客。',{input:link(active,'recover',active.recovery)});};
  $('backup').onclick=()=>run(backup);$('restore').onclick=()=>$('backupFile').click();$('backupFile').onchange=e=>{const file=e.target.files[0];e.target.value='';run(()=>restoreFile(file));};$('privacy').onclick=privacy;$('homeHelp').onclick=privacy;
  $('deleteTree').onclick=()=>panel('删除这棵圣诞树？','删除后无法从云端恢复。已导出的文件、他人保存的副本和其他设备的本地草稿不受影响。建议先下载加密备份。',{actions:[['确认永久删除',async()=>{if(active.mode==='cloud'){await api('delete',{id:active.id});}vault.trees=vault.trees.filter(t=>t.id!==active.id);persist();dirty=false;active=null;setItems([]);list();$('panel').close();$('home').hidden=false;status('已删除此树');},true]]});
  window.addEventListener('tree-change',e=>{
    if(!active||!writable())return;
    try{validateItems(e.detail);active.items=structuredClone(e.detail);persist();
      if(active.mode==='cloud'){dirty=true;active.pending=true;active.base=base;persist();status('修改已保存到本机，等待云端同步…');clearTimeout(timer);timer=setTimeout(()=>run(save),1500);}else status('已保存在这台设备');
    }catch(err){status('修改未保存：'+err.message);}
  });
  window.addEventListener('online',()=>{if(dirty)run(save);});
  window.addEventListener('focus',()=>{if(active?.mode==='cloud'&&!dirty&&!saving)run(refresh);});
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  window.addEventListener('hashchange',()=>{
    const incoming=location.hash;history.replaceState(null,'',location.pathname+location.search);
    if(incoming)run(()=>openLink(location.origin+location.pathname+incoming));
  });
  window.addEventListener('storage',e=>{if(e.key==='xmas.v2'){status('另一个标签页修改了本机数据，请导出当前草稿后重新打开页面');if(active?.mode==='cloud'){active.role='view';controls();}}});
  const initial=window.treeBridge.get();
  if(!vault.trees.length){const legacy=localStorage.getItem('xmasTreeItems_v1');if(legacy){localStorage.setItem('xmasTreeItems_v1.original',legacy);newLocal(initial);}else newLocal();}
  list();active=vault.trees.find(t=>t.mode==='local')||null;if(active){base=structuredClone(active.items||[]);setItems(base);}controls();
  if(fragment)run(()=>openLink(location.origin+location.pathname+fragment));
  else if(localStorage.getItem('xmas.recovery.pending')){
    const pending=JSON.parse(localStorage.getItem('xmas.recovery.pending'));
    panel('上次恢复可能尚未完成','请先保存以下候选管理凭证。如果提示无效，再使用原管理凭证。',{input:link(pending,'recover',pending.next,pending.key)});
  }
}
window.xmasSecurity={compressPhoto,validateItems,canEdit:()=>writable()&&!saving};
setup();
