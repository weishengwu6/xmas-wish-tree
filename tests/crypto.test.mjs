import test from 'node:test';
import assert from 'node:assert/strict';
import {randomSecret,seal,open,pack,unpack,validateItems,b64} from '../crypto.js';
import {merge} from '../merge.js';
const text=new TextEncoder().encode('愿你平安 🎄');
const gift=(id,msg='你好')=>({id,kind:'gift',theta:1,yNorm:.5,msg,color:'#e53935'});
test('AES-256-GCM roundtrip, IV uniqueness, wrong key/context/tampering rejected',async()=>{
 const k=randomSecret(),a=await seal(k,text,'a'),b=await seal(k,text,'a');
 assert.equal(k.length,43);assert.notEqual(a.iv,b.iv);assert.deepEqual(await open(k,a,'a'),text);
 await assert.rejects(open(randomSecret(),a,'a'));await assert.rejects(open(k,a,'b'));
 await assert.rejects(open(k,{...a,data:(a.data[0]==='A'?'B':'A')+a.data.slice(1)},'a'));
});
test('snapshot binds tree ID and supports ciphertext reuse without re-upload',async()=>{
 const k=randomSecret(),id=crypto.randomUUID(),photo={id:'p',kind:'photo',theta:0,yNorm:.3,img:'data:image/jpeg;base64,/9j/2Q==',ar:1,caption:'文字'};
 const a=await pack(k,id,[gift('g'),photo]),b=await pack(k,id,[gift('g','修改'),photo],a.cache);
 assert.equal(b.wire.photos[0].unchanged,true);assert.equal(b.wire.photos[0].box,undefined);
 assert.deepEqual(await unpack(k,id,a.wire),[gift('g'),photo]);await assert.rejects(unpack(k,'other',a.wire));
});
test('reject hostile image URLs, invalid schema, duplicate IDs, excessive photos and oversized photos',()=>{
 assert.throws(()=>validateItems([{id:'p',kind:'photo',theta:0,yNorm:.5,img:'https://evil.example/tracker',ar:1}]));
 assert.throws(()=>validateItems([gift('a'),gift('a')]));assert.throws(()=>validateItems([{...gift('a'),yNorm:NaN}]));
 const p={id:'p',kind:'photo',theta:0,yNorm:.5,img:'data:image/jpeg;base64,/9j/2Q==',ar:1};
 assert.throws(()=>validateItems(Array.from({length:11},(_,i)=>({...p,id:''+i}))));
 assert.throws(()=>validateItems([{...p,img:'data:image/jpeg;base64,'+Buffer.concat([Buffer.from([255,216]),Buffer.alloc(102400)]).toString('base64')}]));
 assert.equal(validateItems([{...gift('x'),msg:'<img src=x onerror=alert(1)>'}])[0].msg,'<img src=x onerror=alert(1)>');
});
test('multi-device additions merge; edit/edit and delete/edit stop',()=>{
 assert.equal(merge([], [gift('a')],[gift('b')]).items.length,2);
 assert.deepEqual(merge([gift('a')],[gift('a','左')],[gift('a','右')]).conflicts,['a']);
 assert.deepEqual(merge([gift('a')],[],[gift('a','右')]).conflicts,['a']);
 assert.equal(merge([gift('a')],[],[gift('a')]).items.length,0);
});
test('gift photos use the same encrypted slots and shared photo limit',async()=>{
 const key=randomSecret(),id=crypto.randomUUID();
 const attachment={...gift('g'),img:'data:image/jpeg;base64,/9j/2Q==',ar:1};
 const photo={id:'p',kind:'photo',theta:0,yNorm:.3,img:attachment.img,ar:1,caption:''};
 const packed=await pack(key,id,[attachment,photo,gift('plain')]);
 assert.deepEqual(packed.wire.photos.map(item=>item.id),['g','p']);
 assert.ok(!JSON.stringify(packed.wire).includes(attachment.img));
 assert.deepEqual(await unpack(key,id,packed.wire),[attachment,photo,gift('plain')]);
 await assert.rejects(unpack(key,id,{...packed.wire,photos:packed.wire.photos.slice(1)}),/照片数据不完整/);
 const photos=Array.from({length:10},(_,i)=>({...photo,id:'p'+i}));
 assert.throws(()=>validateItems([...photos,attachment]),/最多 10 张/);
 assert.throws(()=>validateItems([{...attachment,img:'https://example.org/image.jpg'}]));
});
