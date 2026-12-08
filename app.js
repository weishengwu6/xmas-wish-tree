import {randomSecret,pack,unpack,validateItems,compressPhoto} from './crypto.js?v=20261208-gift-photo';
import {api,resetSession} from './cloud.js?v=20261208-release';
import {merge} from './merge.js';
const $=id=>document.getElementById(id);
let vault;try{vault=JSON.parse(localStorage.getItem('xmas.v2')||'{"trees":[]}');}catch{vault={trees:[]};}
let active=null, base=[], dirty=false, saving=false, generation=0, cache=null;
const fragment=location.hash;history.replaceState(null,'',location.pathname+location.search);
function persist(){localStorage.setItem('xmas.v2',JSON.stringify(vault));}
function status(s){$('syncStatus').textContent=s;}
function message(s){return panel('温馨提示',s);}
function panel(title,text,{input=null,actions=[]}={}){
  $('panelTitle').textContent=title;$('panelText').textContent=text;$('panelValue').hidden=input===null;$('panelValue').value=input||'';
  $('panelValue').readOnly=Boolean(input);
  $('panelActions').replaceChildren();
  for(const [label,fn,danger] of actions){
    const button=document.createElement('button');
    button.textContent=label;
    button.className=danger?'modal-danger':actions.length===1?'modal-primary':'modal-secondary';
    button.onclick=()=>run(fn);
    $('panelActions').append(button);
  }
  if(!$('panel').open)$('panel').showModal();
}
const run=fn=>Promise.resolve().then(fn).catch(e=>{status('操作未完成；本机草稿仍保留');message(e.message||'操作失败，请稍后重试');});
function setItems(items,options){window.treeBridge.set(items,options);}
function currentItems(){return window.treeBridge.get();}
async function decryptRemote(t,remote){
  if(t.rotation){
    try{const items=await unpack(t.rotation.key,t.id,remote.payload);t.key=t.rotation.key;t.recovery=t.rotation.recovery;delete t.rotation;persist();return items;}catch{}
  }
  return unpack(t.key,t.id,remote.payload);
}
function writable(){return !active || active.mode!=='cloud'||['owner','edit'].includes(active.role);}
function controls(){
  for(const id of ['btnGift','btnPhoto','btnManage'])$(id).disabled=!writable()||saving;
  $('syncNow').disabled=saving;
  $('goHome').disabled=saving;
}
function list(){
  const listElement=$('myTrees');
  listElement.replaceChildren();
  const trees=vault.trees.filter(tree=>tree.mode!=='local'||tree.items?.length);
  if(!trees.length){
    const empty=document.createElement('p');
    empty.textContent='还没有圣诞树。创建一棵，挂上第一个心愿吧。';
    listElement.append(empty);
  }
  for(const tree of trees){
    const row=document.createElement('div');
    row.className='tree-row';
    const openTree=document.createElement('button');
    openTree.className='open-tree';
    const icon=document.createElement('span');
    icon.className='tree-row-icon';
    icon.setAttribute('aria-hidden','true');
    icon.textContent='🎄';
    const label=document.createElement('span');
    label.className='tree-row-label';
    const name=document.createElement('strong');
    name.textContent=tree.name||'我的圣诞树';
    const detail=document.createElement('small');
    const location=tree.mode==='draft'?'草稿':tree.mode==='cloud'?(tree.pending?'云端 · 待保存':'云端'):'本机副本';
    detail.textContent=`${location} · ${tree.id.slice(0,6)}`;
    label.append(name,detail);
    openTree.append(icon,label);
    openTree.onclick=()=>run(()=>activate(tree));
    row.append(openTree);
    const canDelete=tree.mode!=='cloud'||tree.role==='owner';
    const remove=document.createElement('button');
    remove.className=canDelete?'remove-tree':'forget-tree';
    remove.textContent=canDelete?'删除':'移除';
    remove.setAttribute('aria-label',`${remove.textContent}圣诞树 ${tree.id.slice(0,6)}`);
    remove.onclick=()=>canDelete?confirmDelete(tree):confirmForget(tree);
    row.append(remove);
    listElement.append(row);
  }
}
function showHome(){
  list();
  $('home').hidden=false;
}
function forgetTree(tree,notice){
  if(active===tree){
    generation++;
    dirty=false;
    active=null;
    setItems([]);
    controls();
  }
  vault.trees=vault.trees.filter(entry=>entry.id!==tree.id);
  persist();
  $('panel').close();
  status(notice);
  showHome();
}
function confirmForget(tree,reason=''){
  const explanation=reason+'此操作只会移除当前浏览器中的列表记录和本机内容。云端数据与已有分享链接保持原状。';
  panel('从本机列表移除？',explanation,{actions:[['确认移除',()=>{
    if(saving)throw Error('正在保存，请稍后再移除');
    forgetTree(tree,'已从本机列表移除');
  },true]]});
}
function confirmDelete(tree){
  const cloud=tree.mode==='cloud';
  const explanation=cloud?'将永久删除云端的照片、愿望和邀请。分享链接会失效。':'将从当前浏览器删除这棵树。';
  panel('删除这棵圣诞树？',explanation,{actions:[['确认删除',async()=>{
    if(saving)throw Error('正在保存，请稍后再删除');
    if(cloud){
      try {
        await api('delete',{id:tree.id});
      } catch(error) {
        if(!/没有访问权限|只有管理者可以执行此操作/.test(error.message))throw error;
        confirmForget(tree,'云端记录已不存在，或当前登录没有删除权限。');
        return;
      }
    }
    forgetTree(tree,'已删除圣诞树');
  },true]]});
}
async function activate(tree){
  if(saving)throw Error('正在保存，请稍候');
  generation++;active=tree;dirty=!!tree.pending;cache=null;base=structuredClone(tree.base||tree.items||[]);setItems(tree.items||[]);controls();$('home').hidden=true;
  status(tree.mode==='draft'?'本机草稿 · 点击「保存」上传':tree.mode==='local'?'仅保存在这台设备':'正在确认云端权限…');
  if(tree.mode==='cloud'){
    active.role='view';controls();
    if(dirty){
      const opened=generation;
      const remote=await api('get',{id:tree.id});
      if(opened!==generation)return;
      tree.role=remote.role;
      controls();
      status('修改已留在本机 · 点击「保存」上传');
    }
    else await refresh();
  }
}
function newLocal(items=[]){const t={id:crypto.randomUUID(),name:'我的圣诞树',mode:'local',items:structuredClone(items)};vault.trees.push(t);persist();return t;}
async function refresh(){
  if(!active||active.mode!=='cloud')return;
  if(dirty)throw Error('你有未同步修改。请先同步；遇到冲突可选择保存本地副本。');
  const t=active,g=generation;const remote=await api('get',{id:t.id});
  const items=await decryptRemote(t,remote);
  if(g!==generation||dirty||saving)return;
  t.role=remote.role;t.revision=remote.revision;t.items=items;t.pending=false;base=structuredClone(items);t.base=base;
  setItems(items,{preservePlacement:writable()});persist();controls();status('云端已同步 · '+({owner:'管理者',edit:'可共同编辑',view:'只读访问'}[t.role]));
}
function link(t,kind,token,key=t.key){const f=new URLSearchParams({tree:t.id,key,[kind]:token});return location.origin+location.pathname+'#'+f;}
function newDraft(){
  const draft={id:crypto.randomUUID(),name:'我的圣诞树',mode:'draft',items:[]};
  vault.trees.push(draft);
  persist();
  return activate(draft);
}
async function publishDraft(){
  if(saving)return;
  const draft=active;
  saving=true;
  controls();
  try {
    status('正在加密并保存…');
    const items=validateItems(currentItems());
    // Reuse the same ID and key if the first response was lost.
    draft.key??=randomSecret();
    persist();
    const packed=await pack(draft.key,draft.id,items);
    let remoteItems=items;
    let revision=0;
    try {
      const created=await api('create',{id:draft.id,recovery:randomSecret(),payload:packed.wire});
      revision=created.revision;
      cache=packed.cache;
    } catch(error) {
      if(error.message!=='编号已存在')throw error;
      const remote=await api('get',{id:draft.id});
      if(remote.role!=='owner')throw error;
      remoteItems=await unpack(draft.key,draft.id,remote.payload);
      revision=remote.revision;
      cache=null;
    }
    base=structuredClone(remoteItems);
    dirty=JSON.stringify(items)!==JSON.stringify(remoteItems);
    Object.assign(draft,{mode:'cloud',role:'owner',revision,items,base,pending:dirty});
    persist();
    status(dirty?'云端树已创建 · 再点「保存」上传新修改':'云端已保存');
  } finally {
    saving=false;
    controls();
  }
}
async function save(){
  if(!dirty||saving||active?.mode!=='cloud')return;
  if(!writable())throw Error('你只有查看权限，草稿可另存到本地');
  saving=true;controls();const t=active,g=generation;let items=structuredClone(currentItems());
  try{
    status('正在加密并保存…');const remote=await api('get',{id:t.id});
    if(remote.revision!==t.revision){
      // Three-way merge is performed by stable item IDs. Same-item edits never silently win.
      const theirs=await decryptRemote(t,remote),merged=merge(base,items,theirs);
      if(merged.conflicts.length){panel('两台设备修改了同一个挂件','为避免覆盖，这次修改尚未上传。可以保留本机副本，或打开云端版本。',{actions:[['保留本地副本并打开',()=>activate(newLocal(items))],['放弃本次修改并获取云端',async()=>{dirty=false;try{await refresh();}catch(error){dirty=true;throw error;}finally{$('panel').close();}},true]]});return;}
      if(g!==generation)return;validateItems(merged.items);items=merged.items;setItems(items,{preservePlacement:true});t.items=items;base=theirs;t.base=theirs;t.revision=remote.revision;dirty=true;persist();
    }
    const packed=await pack(t.key,t.id,items,cache),result=await api('save',{id:t.id,revision:t.revision,payload:packed.wire});
    if(g!==generation)return;t.revision=result.revision;base=items;cache=packed.cache;
    dirty=JSON.stringify(currentItems())!==JSON.stringify(items);t.pending=dirty;t.base=base;persist();status(dirty?'还有新修改，等待保存':'云端已同步');
  }catch(e){status('尚未同步：'+e.message+' · 本机草稿已保留');throw e;}
  finally{saving=false;controls();}
}
function copyPendingLink(linkReady){
  if(!navigator.clipboard?.write || typeof ClipboardItem!=='function')return Promise.resolve(false);
  // Safari requires the clipboard write to start during the click. The link
  // itself resolves only once Supabase has registered the invitation.
  const content=linkReady.then(value=>new Blob([value],{type:'text/plain'}));
  content.catch(()=>{});
  try {
    return navigator.clipboard.write([new ClipboardItem({'text/plain':content})]).then(()=>true,()=>false);
  } catch {
    return Promise.resolve(false);
  }
}
async function copyLinkText(value){
  if(!navigator.clipboard?.writeText)return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {return false;}
}
async function invite(role){
  const tree=active;
  if(tree?.role!=='owner')throw Error('只有管理者可以邀请');
  const token=randomSecret();
  const linkReady=api('share',{id:tree.id,token,role}).then(()=>link(tree,'invite',token));
  const pendingCopy=copyPendingLink(linkReady);
  const value=await linkReady;
  const guidance='仅发送给信任的人。链接里的内容可被对方保存，邀请 30 天后到期。';
  const updateCopyStatus=text=>{
    if($('panel').open && $('panelValue').value===value)$('panelText').textContent=text+'\n\n'+guidance;
  };
  panel(role==='view'?'只读分享':'共同编辑邀请','链接已生成，正在尝试复制…\n\n'+guidance,{
    input:value,
    actions:[['复制链接',async()=>{
      if(await copyLinkText(value)){updateCopyStatus('链接已复制');return;}
      const field=$('panelValue');
      if(!$('panel').open || field.value!==value)return;
      field.focus();
      field.select();
      let copied=false;
      try {copied=document.execCommand('copy');} catch {}
      updateCopyStatus(copied?'链接已复制':'请长按下方链接，选择全选并复制。');
    }]]
  });
  const copied=await pendingCopy || await copyLinkText(value);
  updateCopyStatus(copied?'链接已自动复制':'自动复制未成功，可点击「复制链接」或长按复制。');
}
async function openLink(value){const u=new URL(value),f=new URLSearchParams(u.hash.slice(1)),id=f.get('tree'),key=f.get('key');
  if(!/^[0-9a-f-]{36}$/i.test(id||'')||!key||! /^[A-Za-z0-9_-]{43}$/.test(key))throw Error('链接不完整，请确认包含 # 后面的内容');
  if(dirty)throw Error('请先保存当前修改');
  const recovery=f.get('recover');
  const token=recovery||f.get('invite');if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))throw Error('缺少访问凭证');
  if(recovery)await api('recover',{id,token:recovery});
  else await api('join',{id,token});
  const remote=await api('get',{id});const items=await unpack(key,id,remote.payload);
  let t=vault.trees.find(t=>t.id===id);if(!t){t={id};vault.trees.push(t);}
  const savedRecovery=remote.role==='owner'&&t.key===key?t.recovery:null;
  Object.assign(t,{mode:'cloud',key,recovery:recovery||savedRecovery,role:remote.role,revision:remote.revision,items});
  persist();$('panel').close();await activate(t);
  if(recovery){localStorage.removeItem('xmas.recovery.pending');status('管理权限已恢复 · 继续使用原管理凭证');}
}
function privacy(){panel('隐私与帮助','本地模式仅保存在当前浏览器。云端内容在这台设备加密后上传；我们能看到树编号、身份编号、访问关系、密文长度和时间，无法直接阅读照片和文字。\n\n分享与管理链接都是秘密，请勿公开。拿到链接的人能保存内容；撤销无法收回已下载的副本。清除浏览器数据后，可能无法重新管理此前创建的树。网站代码遭到篡改、设备感染或浏览器扩展不安全时，加密不能保护正在查看的内容。\n\n云端验证使用 Cloudflare Turnstile，Supabase 提供托管服务。无广告或访问分析。请勿上传违法或他人的敏感照片。详见仓库 PRIVACY.md 和 SECURITY.md。',{actions:[['重置本机登录',()=>{resetSession();status('登录已重置；已有管理链接可用于恢复身份');}]]});}
function showShare(){
  if(active?.mode==='draft')return message('请先点击「保存」，上传后就可以分享。');
  if(active?.mode!=='cloud'||active.role!=='owner'){
    return message('云端树的拥有者可以创建分享链接。');
  }
  panel('分享圣诞树','选择好友的权限。',{
    actions:[['只读',()=>invite('view')],['可编辑',()=>invite('edit')]]
  });
}
function setup(){
  $('panelClose').onclick=()=>$('panel').close();
  $('goHome').onclick=showHome;
  $('newCloud').onclick=()=>run(newDraft);
  $('joinTree').onclick=()=>panel('打开分享或管理链接','粘贴完整链接。链接只在本机解析，解密钥匙不会发送给服务器。',{input:'',actions:[['打开',()=>openLink($('panelValue').value.trim())]]});
  $('syncNow').onclick=()=>run(()=>{
    if(active?.mode==='draft')return publishDraft();
    if(active?.mode==='cloud')return dirty?save():refresh();
    persist();status('已保存在这台设备');
  });
  $('shareTree').onclick=showShare;
  $('homeHelp').onclick=privacy;
  window.addEventListener('tree-change',e=>{
    if(!active||!writable())return;
    try{validateItems(e.detail);active.items=structuredClone(e.detail);
      if(active.mode==='cloud'){dirty=true;active.pending=true;active.base=base;}
      persist();
      status(active.mode==='local'?'已保存在这台设备':'修改已留在本机 · 点击「保存」上传');
    }catch(err){status('修改未保存：'+err.message);}
  });
  window.addEventListener('focus',()=>{if(active?.mode==='cloud'&&!dirty&&!saving)run(refresh);});
  window.addEventListener('hashchange',()=>{
    const incoming=location.hash;history.replaceState(null,'',location.pathname+location.search);
    if(incoming)run(()=>openLink(location.origin+location.pathname+incoming));
  });
  window.addEventListener('storage',e=>{if(e.key==='xmas.v2'){status('另一个标签页修改了本机数据，请导出当前草稿后重新打开页面');if(active?.mode==='cloud'){active.role='view';controls();}}});
  const initial=window.treeBridge.get();
  if(!localStorage.getItem('xmas.legacyImported')){
    const legacy=localStorage.getItem('xmasTreeItems_v1');
    if(legacy && initial.length && !localStorage.getItem('xmasTreeItems_v1.original')){
      localStorage.setItem('xmasTreeItems_v1.original',legacy);
      newLocal(initial);
    }
    localStorage.setItem('xmas.legacyImported','1');
  }
  list();active=vault.trees.find(t=>t.mode==='local')||null;if(active){base=structuredClone(active.items||[]);setItems(base);}controls();
  if(fragment)run(()=>openLink(location.origin+location.pathname+fragment));
}
window.xmasSecurity={compressPhoto,validateItems,canEdit:()=>writable()&&!saving};
setup();
