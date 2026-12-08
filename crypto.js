const enc = new TextEncoder(), dec = new TextDecoder();
export const MAX_PHOTO = 100 * 1024;
export function b64(bytes) {
  let s = ''; for (const n of new Uint8Array(bytes)) s += String.fromCharCode(n);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
export function unb64(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw Error('无效的凭证或加密数据');
  return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}
export const randomSecret = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export async function seal(key, bytes, context) {
  const k = await crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return {iv:b64(iv), data:b64(await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:enc.encode(context)}, k, bytes))};
}
export async function open(key, box, context) {
  if (unb64(box.iv).length !== 12) throw Error('无效的加密数据');
  const k = await crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv:unb64(box.iv), additionalData:enc.encode(context)}, k, unb64(box.data)));
}
export function validateItems(items) {
  if (!Array.isArray(items) || items.length > 200) throw Error('最多保存 200 个挂件');
  const ids = new Set(); let photos = 0;
  return items.map(x => {
    if (!x || !['gift','photo'].includes(x.kind) || typeof x.id !== 'string' || x.id.length > 100 || ids.has(x.id) ||
        !Number.isFinite(x.theta) || !Number.isFinite(x.yNorm) || x.yNorm < 0 || x.yNorm > 1) throw Error('挂件数据格式不正确');
    ids.add(x.id);
    const text = v => { if (v != null && (typeof v !== 'string' || v.length > 2000)) throw Error('每段文字最多 2000 字'); return v || ''; };
    const common = {id:x.id, kind:x.kind, theta:x.theta, yNorm:x.yNorm};
    const item=x.kind==='gift'
      ? {...common,msg:text(x.msg),color:/^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#e53935'}
      : {...common,caption:text(x.caption)};
    if (x.kind==='gift' && x.img==null && x.ar==null) return item;
    if (++photos > 10 || typeof x.img !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(x.img)) throw Error('最多 10 张照片，仅接受重新编码的 JPEG');
    const bytes = Uint8Array.from(atob(x.img.split(',')[1]), c => c.charCodeAt(0));
    if (bytes.length > MAX_PHOTO || bytes[0] !== 255 || bytes[1] !== 216 || !Number.isFinite(x.ar) || x.ar <= 0 || x.ar > 100) throw Error('照片无效或超过 100 KB');
    if (x.kind==='photo') return {...common,img:x.img,ar:x.ar,caption:item.caption};
    return {...item,img:x.img,ar:x.ar};
  });
}
export async function pack(key, treeId, items, previous = null) {
  const clean = validateItems(items), photos = [];
  for (const x of clean) if (x.img) {
    const bytes = Uint8Array.from(atob(x.img.split(',')[1]), c => c.charCodeAt(0));
    const digest = b64(await crypto.subtle.digest('SHA-256', bytes));
    // Content hashes remain local; unchanged ciphertext avoids redundant uploads.
    const cached = previous?.find(p => p.id === x.id && p.digest === digest);
    const box = cached?.box || await seal(key, bytes, `xmas:1:${treeId}:photo:${x.id}`);
    photos.push({id:x.id,box,digest,unchanged:!!cached}); delete x.img;
  }
  const content = enc.encode(JSON.stringify(clean));
  if (content.length > 32768) throw Error('文字总量过大，请减少挂件或文字');
  return {wire:{content:await seal(key, content, `xmas:1:${treeId}:content`),photos:photos.map(({id,box,unchanged})=>unchanged?{id,unchanged:true}:{id,box})},cache:photos};
}
export async function unpack(key, treeId, wire) {
  const items = JSON.parse(dec.decode(await open(key, wire.content, `xmas:1:${treeId}:content`)));
  // Aspect ratio marks a gift attachment in the encrypted metadata.
  for (const x of items) if (x.kind === 'photo' || (x.kind==='gift' && x.ar!=null)) {
    const photo = wire.photos.find(p => p.id === x.id);
    if (!photo) throw Error('照片数据不完整');
    const bytes = await open(key, photo.box, `xmas:1:${treeId}:photo:${x.id}`);
    let raw = ''; for (const n of bytes) raw += String.fromCharCode(n);
    x.img = 'data:image/jpeg;base64,' + btoa(raw);
  }
  return validateItems(items);
}
export async function compressPhoto(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 20*1024*1024) throw Error('请选择 20 MB 以内的 JPG、PNG 或 WebP 照片');
  const url = URL.createObjectURL(file), im = new Image();
  try {
    await new Promise((ok,no) => {im.onload=ok; im.onerror=()=>no(Error('无法读取照片，请转换为 JPG 后重试')); im.src=url;});
    if (im.width*im.height > 40_000_000) throw Error('照片分辨率过大');
    const c = document.createElement('canvas'); let edge = 960;
    for (let attempt=0; attempt<8; attempt++,edge=Math.floor(edge*.75)) {
      const scale=Math.min(1,edge/Math.max(im.width,im.height));
      c.width=Math.max(1,Math.round(im.width*scale)); c.height=Math.max(1,Math.round(im.height*scale));
      c.getContext('2d').drawImage(im,0,0,c.width,c.height);
      const blob = await new Promise(r=>c.toBlob(r,'image/jpeg',.78));
      if (blob && blob.size<=MAX_PHOTO) return {dataUrl:await new Promise((ok,no)=>{const r=new FileReader(); r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(blob);}),ar:c.width/c.height};
    }
    throw Error('照片无法压缩至 100 KB');
  } finally {URL.revokeObjectURL(url);}
}
