import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
export async function database(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,bucket_id text);alter table storage.objects enable row level security;`);
 await db.exec(await readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8'));
 let queue=Promise.resolve();
 return {db,call(user,op,p){
  const result=queue.then(async()=>{
   await db.query('insert into auth.users values($1) on conflict do nothing',[user]);
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec('set role authenticated');
   try{return (await db.query('select public.tree_api($1,$2::jsonb) r',[op,JSON.stringify(p)])).rows[0].r;}finally{await db.exec('reset role');}
  });queue=result.catch(()=>{});return result;
 }};
}
