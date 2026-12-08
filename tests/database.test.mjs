import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {randomSecret,b64} from '../crypto.js';
// Executes production SQL in embedded PostgreSQL. Supabase's auth/storage schemas
// are fixtures. All application functions, including SHA-256, run unchanged.
test('database permissions, quotas, recovery, revocation and stale writes',async t=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema extensions;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,bucket_id text);alter table storage.objects enable row level security;
 `);
 const sql=await readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8');
 await db.exec(sql);
 const owner=crypto.randomUUID(),viewer=crypto.randomUUID(),editor=crypto.randomUUID(),outsider=crypto.randomUUID(),id=crypto.randomUUID();
 for(const u of [owner,viewer,editor,outsider])await db.query('insert into auth.users values($1)',[u]);
 const call=async(u,op,p={})=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[u||'']);await db.exec('set role authenticated');
  try{return (await db.query('select public.tree_api($1,$2::jsonb) as r',[op,JSON.stringify(p)])).rows[0].r;}finally{await db.exec('reset role');}
 };
 const box=n=>({iv:b64(new Uint8Array(12)),data:b64(new Uint8Array(n))});
 const payload={content:box(24),photos:[]},recovery=randomSecret(),viewToken=randomSecret(),editToken=randomSecret();
 await t.test('owner creates tree; unrelated identity cannot read or list it',async()=>{
  assert.deepEqual(await call(owner,'create',{id,recovery,payload}),{revision:0});
  assert.match((await call(outsider,'get',{id})).error,/权限/);assert.deepEqual(await call(outsider,'list'),[]);
  assert.equal((await call(owner,'get',{id})).role,'owner');
 });
 await t.test('RLS enabled and direct table read/write forbidden',async()=>{
  const rows=(await db.query("select relrowsecurity from pg_class where oid in ('public.trees'::regclass,'public.tree_photos'::regclass,'public.tree_members'::regclass,'public.tree_shares'::regclass)")).rows;
  assert.ok(rows.every(r=>r.relrowsecurity));await db.exec('set role authenticated');
  await assert.rejects(db.query('select * from public.trees'),/permission denied/);
  await assert.rejects(db.query('delete from public.trees'),/permission denied/);await db.exec('reset role');
 });
 await t.test('viewer can redeem but cannot save, share, rotate, delete or access other trees',async()=>{
  await call(owner,'share',{id,token:viewToken,role:'view'});assert.equal((await call(viewer,'join',{id,token:viewToken})).role,'view');
  assert.equal((await call(viewer,'get',{id})).role,'view');
  for(const op of ['save','share','rotate','delete','revoke'])assert.ok((await call(viewer,op,{id,revision:0,payload,token:randomSecret(),recovery:randomSecret()})).error,op);
 });
 await t.test('editor saves; stale revision rejected atomically',async()=>{
  await call(owner,'share',{id,token:editToken,role:'edit'});await call(editor,'join',{id,token:editToken});
  assert.equal((await call(editor,'save',{id,revision:0,payload})).revision,1);
  assert.match((await call(editor,'save',{id,revision:0,payload})).error,/版本冲突/);
 });
 await t.test('malicious requests cannot exceed 10 photos or 100KB + tag or spoof retained slots',async()=>{
  const photo=i=>({id:''+i,box:box(32)});
  assert.match((await call(editor,'save',{id,revision:1,payload:{...payload,photos:Array.from({length:11},(_,i)=>photo(i))}})).error,/10/);
  assert.match((await call(editor,'save',{id,revision:1,payload:{...payload,photos:[{id:'p',box:box(102417)}]}})).error,/100 KB/);
  assert.match((await call(editor,'save',{id,revision:1,payload:{...payload,photos:[{id:'p',unchanged:true}]}})).error,/引用不存在/);
  const good={...payload,photos:[photo(0)]};assert.equal((await call(editor,'save',{id,revision:1,payload:good})).revision,2);
  assert.equal((await call(editor,'save',{id,revision:2,payload:{...payload,photos:[{id:'0',unchanged:true}]}})).revision,3);
  assert.equal((await call(owner,'get',{id})).payload.photos.length,1);
 });
 await t.test('revocation blocks existing membership and re-redemption',async()=>{
  const shares=await call(owner,'shares',{id});await call(owner,'revoke',{id,share:shares.find(x=>x.role==='view').id});
  assert.ok((await call(viewer,'get',{id})).error);assert.ok((await call(viewer,'join',{id,token:viewToken})).error);
 });
 await t.test('recovery transfers management, retains the credential and removes invitations',async()=>{
  await db.exec(await readFile(new URL('../supabase/upgrade-stable-recovery.sql',import.meta.url),'utf8'));
  assert.ok((await call(outsider,'recover',{id,token:randomSecret()})).error);
  assert.match((await call(outsider,'recover',{id,token:recovery,next:randomSecret()})).error,/版本过旧/);
  assert.equal((await call(owner,'recover',{id,token:recovery})).ok,true);
  assert.equal((await call(editor,'get',{id})).role,'edit');
  assert.equal((await call(outsider,'recover',{id,token:recovery})).ok,true);
  assert.ok((await call(owner,'get',{id})).error);assert.ok((await call(editor,'get',{id})).error);
  assert.equal((await call(owner,'recover',{id,token:recovery})).ok,true);
  assert.ok((await call(outsider,'get',{id})).error);
  assert.equal((await call(outsider,'recover',{id,token:recovery})).ok,true);
  assert.equal((await call(outsider,'get',{id})).role,'owner');
 });
 await t.test('owner rotation invalidates all old invitations and revision',async()=>{
  await call(outsider,'share',{id,token:viewToken,role:'view'});await call(viewer,'join',{id,token:viewToken});
  assert.equal((await call(outsider,'rotate',{id,revision:3,payload,recovery:randomSecret()})).revision,4);
  assert.ok((await call(owner,'recover',{id,token:recovery})).error);
  assert.ok((await call(viewer,'get',{id})).error);assert.ok((await call(viewer,'join',{id,token:viewToken})).error);
 });
 await t.test('two owned trees per identity, quota released after deletion, and global capacity',async()=>{
  const second=crypto.randomUUID(), third=crypto.randomUUID(), other=crypto.randomUUID(), otherRecovery=randomSecret();
  assert.equal((await call(outsider,'create',{id:second,recovery:randomSecret(),payload})).revision,0);
  assert.match((await call(outsider,'create',{id:third,recovery:randomSecret(),payload})).error,/最多拥有 2 棵/);
  assert.equal((await call(owner,'create',{id:other,recovery:otherRecovery,payload})).revision,0);
  assert.match((await call(outsider,'recover',{id:other,token:otherRecovery})).error,/已拥有 2 棵/);
  assert.equal((await call(outsider,'delete',{id:second})).ok,true);
  assert.equal((await call(outsider,'create',{id:third,recovery:randomSecret(),payload})).revision,0);
  await db.exec('update private.limits set db_ceiling=used_bytes');
  assert.match((await call(owner,'create',{id:crypto.randomUUID(),recovery:randomSecret(),payload})).error,/容量/);
  const before=(await db.query('select used_bytes from private.limits')).rows[0].used_bytes;
  assert.equal((await call(outsider,'delete',{id})).ok,true);const after=(await db.query('select used_bytes from private.limits')).rows[0].used_bytes;assert.ok(Number(after)<Number(before));
 });
 await t.test('30-day retention: expired trees blocked from reads/writes, hidden from list, delete still allowed',async()=>{
  await db.exec('update private.limits set db_ceiling=838860800');
  const expired=crypto.randomUUID();
  assert.equal((await call(owner,'create',{id:expired,recovery:randomSecret(),payload})).revision,0);
  await db.exec(`update public.trees set created_at=now()-interval '31 days' where id='${expired}'`);
  assert.ok(!(await call(owner,'list')).some(x=>x.id===expired),'list hides expired tree');
  assert.match((await call(owner,'get',{id:expired})).error,/30 天/);
  assert.match((await call(owner,'save',{id:expired,revision:0,payload})).error,/30 天/);
  assert.match((await call(owner,'share',{id:expired,token:randomSecret(),role:'view'})).error,/30 天/);
  assert.equal((await call(owner,'delete',{id:expired})).ok,true,'owner can still delete expired record locally');
 });
 await t.test('purge_expired_trees deletes expired trees, cascades, frees quota; app roles cannot call it',async()=>{
  const old=crypto.randomUUID(),oldToken=randomSecret();
  assert.equal((await call(outsider,'create',{id:old,recovery:randomSecret(),payload:{...payload,photos:[{id:'x',box:box(32)}]}})).revision,0);
  assert.equal((await call(outsider,'share',{id:old,token:oldToken,role:'view'})).ok,true);
  assert.equal((await call(viewer,'join',{id:old,token:oldToken})).role,'view');
  await db.exec(`update public.trees set created_at=now()-interval '31 days' where id='${old}'`);
  const before=(await db.query('select used_bytes from private.limits')).rows[0].used_bytes;
  assert.equal(Number((await db.query('select public.purge_expired_trees() n')).rows[0].n),1);
  assert.equal((await db.query('select count(*)::int n from public.trees where id=$1',[old])).rows[0].n,0);
  for(const table of ['tree_photos','tree_shares','tree_members']){
   assert.equal((await db.query(`select count(*)::int n from public.${table} where tree_id=$1`,[old])).rows[0].n,0,table+' cascaded');
  }
  const after=(await db.query('select used_bytes from private.limits')).rows[0].used_bytes;
  assert.ok(Number(after)<Number(before),'quota bytes freed');
  assert.equal(Number((await db.query('select public.purge_expired_trees() n')).rows[0].n),0,'second purge is a no-op');
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select public.purge_expired_trees()'),/permission denied/);
  await db.exec('reset role');
 });
 await t.test('schema.sql and upgrade-stable-recovery.sql keep tree_api in sync',async()=>{
  const upgradeSql=await readFile(new URL('../supabase/upgrade-stable-recovery.sql',import.meta.url),'utf8');
  const extractBody=source=>{
   const match=source.replaceAll('\r\n','\n').match(/function public\.tree_api[\s\S]*?as \$\$([\s\S]*?)\$\$;/);
   assert.ok(match,'public.tree_api body not found');
   return match[1].trim();
  };
  assert.equal(extractBody(upgradeSql),extractBody(sql),'upgrade-stable-recovery.sql drifted from schema.sql');
 });
 await t.test('failed capability guesses consume rate budget; private bucket closed',async()=>{
  for(let i=0;i<40;i++)await call(editor,'join',{id,token:randomSecret()});assert.match((await call(editor,'join',{id,token:randomSecret()})).error,/频繁/);
  assert.equal((await db.query("select public from storage.buckets where id='tree-photos'")).rows[0].public,false);
  assert.equal((await db.query("select count(*)::int n from pg_policies where schemaname='storage' and permissive='PERMISSIVE'")).rows[0].n,0);
 });
 }finally{await db.close();}
});
