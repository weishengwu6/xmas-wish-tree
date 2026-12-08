-- Fresh Supabase project initialization; run once as postgres in SQL Editor.
-- Application data is ciphertext. Photos use bounded bytea slots in Postgres,
-- atomically committed with content, avoiding Storage reservation/orphan races.
begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.trees (
 id uuid primary key, owner_id uuid not null references auth.users(id),
 revision bigint not null default 0 check(revision>=0),
 content jsonb not null, recovery_hash bytea not null check(octet_length(recovery_hash)=32),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index trees_owner on public.trees(owner_id);
create table public.tree_photos (
 tree_id uuid not null references public.trees on delete cascade,
 id text not null check(length(id) between 1 and 100),
 iv bytea not null check(octet_length(iv)=12),
 ciphertext bytea not null check(octet_length(ciphertext) between 17 and 102416),
 primary key(tree_id,id)
);
create table public.tree_shares (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.trees on delete cascade,
 token_hash bytea not null unique check(octet_length(token_hash)=32),
 role text not null check(role in ('view','edit')), active boolean not null default true,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '30 days'
);
create index shares_tree on public.tree_shares(tree_id);
create table public.tree_members (
 tree_id uuid not null references public.trees on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 share_id uuid not null references public.tree_shares on delete cascade,
 primary key(tree_id,user_id,share_id)
);
create index members_user on public.tree_members(user_id,tree_id);
create table private.limits (
 id boolean primary key default true check(id),
 used_bytes bigint not null default 0 check(used_bytes>=0),
 -- 800 MiB requested global ceiling; a stricter DB ceiling protects the Free DB.
 max_bytes bigint not null default 838860800,
 db_ceiling bigint not null default 209715200,
 cloud_enabled boolean not null default true
);
insert into private.limits(id) values(true);
create table private.rates (
 user_id uuid primary key references auth.users(id) on delete cascade,
 window_at timestamptz not null default now(), n integer not null default 0
);

create function private.access_role(t uuid) returns text language sql stable security definer
set search_path='' as $$
 select case when tr.owner_id=auth.uid() then 'owner'
 when exists(select 1 from public.tree_members m join public.tree_shares s on s.id=m.share_id
 where m.tree_id=tr.id and s.tree_id=tr.id and m.user_id=auth.uid() and s.active and s.expires_at>now() and s.role='edit') then 'edit'
 when exists(select 1 from public.tree_members m join public.tree_shares s on s.id=m.share_id
 where m.tree_id=tr.id and s.tree_id=tr.id and m.user_id=auth.uid() and s.active and s.expires_at>now()) then 'view' end
 from public.trees tr where tr.id=t
$$;
alter table public.trees enable row level security;
alter table public.tree_photos enable row level security;
alter table public.tree_shares enable row level security;
alter table public.tree_members enable row level security;
alter table private.limits enable row level security;
alter table private.rates enable row level security;
-- Direct table API has no grants. Policies remain scoped if SELECT is granted in future.
create policy trees_read on public.trees for select to authenticated using(private.access_role(id) is not null);
create policy photos_read on public.tree_photos for select to authenticated using(private.access_role(tree_id) is not null);
create policy shares_owner on public.tree_shares for select to authenticated using(private.access_role(tree_id)='owner');
create policy memberships_owner on public.tree_members for select to authenticated using(user_id=auth.uid() and private.access_role(tree_id) is not null);
revoke all on public.trees,public.tree_photos,public.tree_shares,public.tree_members from public,anon,authenticated;

create function private.bytes64(s text) returns bytea language plpgsql immutable set search_path='' as $$
begin
 if s is null or s !~ '^[A-Za-z0-9_-]+$' then raise exception 'Invalid encoding'; end if;
 return decode(translate(s,'-_','+/') || repeat('=',(4-length(s)%4)%4),'base64');
end $$;
create function private.base64(b bytea) returns text language sql immutable set search_path='' as $$
 select rtrim(translate(replace(encode(b,'base64'),E'\n',''),'+/','-_'),'=')
$$;
create function private.secret_hash(s text) returns bytea language plpgsql immutable set search_path='' as $$
begin
 if s is null or s !~ '^[A-Za-z0-9_-]{43}$' or octet_length(private.bytes64(s))<>32 then raise exception '无效凭证'; end if;
 return sha256(convert_to(s,'UTF8'));
end $$;
create function private.payload_size(payload jsonb,t uuid default null) returns bigint language plpgsql stable set search_path='' as $$
declare x jsonb; n bigint; count_photos int; existing_bytes bigint;
begin
 if payload is null or jsonb_typeof(payload)<>'object' or jsonb_typeof(payload->'photos') is distinct from 'array'
 or jsonb_typeof(payload->'content') is distinct from 'object' then raise exception '无效数据'; end if;
 if (payload-array['content','photos'])<>'{}'::jsonb or ((payload->'content')-array['iv','data'])<>'{}'::jsonb then raise exception '不允许额外字段'; end if;
 count_photos:=jsonb_array_length(payload->'photos');
 if count_photos>10 then raise exception '最多 10 张照片'; end if;
 if octet_length(private.bytes64(payload#>>'{content,iv}'))<>12 then raise exception '无效 IV'; end if;
 n:=octet_length(private.bytes64(payload#>>'{content,data}'));
 if n<18 or n>32784 then raise exception '文字密文超过限制'; end if;
 n:=n+12;
 for x in select value from jsonb_array_elements(payload->'photos') loop
  if jsonb_typeof(x)<>'object' or (x-array['id','box','unchanged'])<>'{}'::jsonb then raise exception '无效照片字段'; end if;
  if x->>'unchanged'='true' then
   select octet_length(ciphertext)+12 into existing_bytes from public.tree_photos where tree_id=t and id=x->>'id';
   if existing_bytes is null then raise exception '照片引用不存在'; end if;
   n:=n+existing_bytes;continue;
  end if;
  if jsonb_typeof(x->'box') is distinct from 'object' or ((x->'box')-array['iv','data'])<>'{}'::jsonb then raise exception '无效照片密文'; end if;
  if length(x->>'id') not between 1 and 100 or x->>'id' is null or octet_length(private.bytes64(x#>>'{box,iv}'))<>12
  or octet_length(private.bytes64(x#>>'{box,data}')) not between 17 and 102416 then raise exception '照片密文超过 100 KB + 16 字节认证标签'; end if;
  n:=n+12+octet_length(private.bytes64(x#>>'{box,data}'));
 end loop;
 if (select count(distinct value->>'id') from jsonb_array_elements(payload->'photos'))<>count_photos then raise exception '重复照片编号'; end if;
 return n;
end $$;
create function private.tree_bytes(t uuid) returns bigint language sql stable set search_path='' as $$
 select coalesce((select octet_length(private.bytes64(content->>'data'))+12 from public.trees where id=t),0)
 +coalesce((select sum(octet_length(ciphertext)+12) from public.tree_photos where tree_id=t),0)
$$;

-- All mutation paths are serialized through one global quota row, then tree row.
-- Global serialization is deliberate for the expected small Free-tier workload.
-- Keep public.tree_api identical to supabase/upgrade-stable-recovery.sql (enforced by tests/database.test.mjs).
create function public.tree_api(op text,p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); t uuid; tr public.trees; sh public.tree_shares; role_name text;
 lim private.limits; rate private.rates; x jsonb; total bigint; previous_bytes bigint; result jsonb;
begin
 if u is null then raise exception '请先完成匿名登录'; end if;
 if octet_length(p::text)>1500000 then raise exception '请求体过大'; end if;
 -- Do not raise after consuming rate budget on failed credentials: return error JSON.
 insert into private.rates(user_id) values(u) on conflict do nothing;
 select * into rate from private.rates where user_id=u for update;
 if rate.window_at<now()-interval '1 minute' then
  update private.rates set window_at=now(),n=1 where user_id=u;
 elsif rate.n>=40 then return jsonb_build_object('error','操作太频繁，请一分钟后再试');
 else update private.rates set n=n+1 where user_id=u; end if;
 -- Nested exception block rolls back partial writes, preserving the rate charge.
 begin
  if op not in ('list','get','create','save','share','shares','join','recover','revoke','rotate','delete') then raise exception '未知操作'; end if;
  select * into lim from private.limits where id=true for update;
  if op='list' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'revision',revision,'created_at',created_at)) from public.trees where owner_id=u and created_at>=now()-interval '30 days'),'[]'::jsonb);
  end if;
  t:=(p->>'id')::uuid;
  if t is null then raise exception '缺少树编号'; end if;
  select * into tr from public.trees where id=t for update;
  -- 保留期：树自创建起存活 30 天。过期树不可读/写（仅允许 delete 清理本机记录），
  -- 由 supabase/enable-retention-cron.sql 的定时任务真正删除并释放配额。
  if tr.id is not null and tr.created_at<now()-interval '30 days' and op<>'delete' then raise exception '这棵树已超过 30 天期限，已自动删除'; end if;
  if op='create' then
   if tr.id is not null then raise exception '编号已存在'; end if;
   if not lim.cloud_enabled then raise exception '云端新增已暂停，请使用本地模式'; end if;
   if (select count(*) from public.trees where owner_id=u)>=2 then raise exception '最多拥有 2 棵云端树。请先删除一棵已有的树，再保存新树。'; end if;
   total:=private.payload_size(p->'payload');
   if lim.used_bytes+total>least(lim.max_bytes,lim.db_ceiling) or pg_database_size(current_database())>367001600 then raise exception '云端容量接近安全上限，请使用本地模式'; end if;
   insert into public.trees(id,owner_id,content,recovery_hash) values(t,u,p#>'{payload,content}',private.secret_hash(p->>'recovery'));
   for x in select value from jsonb_array_elements(p#>'{payload,photos}') loop
    insert into public.tree_photos values(t,x->>'id',private.bytes64(x#>>'{box,iv}'),private.bytes64(x#>>'{box,data}'));
   end loop;
   update private.limits set used_bytes=used_bytes+total where id=true;
   return jsonb_build_object('revision',0);
  end if;
  if op='join' then
   select * into sh from public.tree_shares where tree_id=t and token_hash=private.secret_hash(p->>'token') and active and expires_at>now();
   if sh.id is null then raise exception '邀请无效、已过期或已撤销'; end if;
   -- Bound amplification from one publicly leaked token.
   if (select count(*) from public.tree_members where tree_id=t)>=100 then raise exception '访客名额已满'; end if;
   insert into public.tree_members values(t,u,sh.id) on conflict do nothing;
   return jsonb_build_object('role',sh.role);
  end if;
  if op='recover' then
   if p ? 'next' then raise exception '页面版本过旧，请刷新后重新打开管理链接'; end if;
   if tr.id is null or tr.recovery_hash is distinct from private.secret_hash(p->>'token') then raise exception '管理凭证无效'; end if;
   if tr.owner_id=u then return jsonb_build_object('ok',true); end if;
   if (select count(*) from public.trees where owner_id=u)>=2 then raise exception '已拥有 2 棵云端树。请先腾出一个名额，再恢复这棵树。'; end if;
   update public.trees set owner_id=u where id=t;
   update public.tree_shares set active=false where tree_id=t;
   delete from public.tree_members where tree_id=t;
   return jsonb_build_object('ok',true);
  end if;
  role_name:=private.access_role(t);
  if role_name is null then raise exception '没有访问权限，分享可能已撤销'; end if;
  if op='get' then
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'box',jsonb_build_object('iv',private.base64(iv),'data',private.base64(ciphertext)))),'[]'::jsonb) into result from public.tree_photos where tree_id=t;
   return jsonb_build_object('revision',tr.revision,'role',role_name,'payload',jsonb_build_object('content',tr.content,'photos',result));
  end if;
  if op in ('save','rotate') then
   if role_name not in ('owner','edit') or (op='rotate' and role_name<>'owner') then raise exception '只有管理者或编辑者可以保存'; end if;
   if (p->>'revision')::bigint is distinct from tr.revision then raise exception '版本冲突，请重新同步'; end if;
   total:=private.payload_size(p->'payload',t); previous_bytes:=private.tree_bytes(t);
   if total>previous_bytes and (not lim.cloud_enabled or lim.used_bytes-previous_bytes+total>least(lim.max_bytes,lim.db_ceiling) or pg_database_size(current_database())>367001600) then raise exception '云端新增已暂停，请保存本地副本'; end if;
   update public.trees set content=p#>'{payload,content}',revision=revision+1,updated_at=now() where id=t;
   delete from public.tree_photos ph where ph.tree_id=t and not exists(select 1 from jsonb_array_elements(p#>'{payload,photos}') v where v->>'id'=ph.id);
   for x in select value from jsonb_array_elements(p#>'{payload,photos}') loop
    if x->>'unchanged'='true' then continue; end if;
    insert into public.tree_photos values(t,x->>'id',private.bytes64(x#>>'{box,iv}'),private.bytes64(x#>>'{box,data}'))
    on conflict(tree_id,id) do update set iv=excluded.iv,ciphertext=excluded.ciphertext
    where tree_photos.iv<>excluded.iv or tree_photos.ciphertext<>excluded.ciphertext;
   end loop;
   update private.limits set used_bytes=used_bytes-previous_bytes+total where id=true;
   if op='rotate' then
    update public.trees set recovery_hash=private.secret_hash(p->>'recovery') where id=t;
    delete from public.tree_shares where tree_id=t;
   end if;
   return jsonb_build_object('revision',tr.revision+1);
  end if;
  if role_name<>'owner' then raise exception '只有管理者可以执行此操作'; end if;
  if op='share' then
   if not lim.cloud_enabled then raise exception '云端新增已暂停'; end if;
   if (select count(*) from public.tree_shares where tree_id=t)>=30 then raise exception '分享数量上限 30，请更换钥匙以清理旧分享'; end if;
   insert into public.tree_shares(tree_id,token_hash,role) values(t,private.secret_hash(p->>'token'),p->>'role');
   return jsonb_build_object('ok',true);
  elsif op='shares' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'role',role,'created_at',created_at)) from public.tree_shares where tree_id=t and active and expires_at>now()),'[]'::jsonb);
  elsif op='revoke' then
   update public.tree_shares set active=false where tree_id=t and id=(p->>'share')::uuid;
   delete from public.tree_members where tree_id=t and share_id=(p->>'share')::uuid;
   return jsonb_build_object('ok',true);
  elsif op='delete' then
   previous_bytes:=private.tree_bytes(t);delete from public.trees where id=t;
   update private.limits set used_bytes=used_bytes-previous_bytes where id=true;
   return jsonb_build_object('ok',true);
  end if;
  raise exception '未知操作';
 exception when others then
  return jsonb_build_object('error',sqlerrm);
 end;
end $$;
revoke all on all functions in schema private from public,anon,authenticated;
revoke all on function public.tree_api(text,jsonb) from public,anon;
grant execute on function public.tree_api(text,jsonb) to authenticated;

-- 保留期清理：删除创建满 30 天的树（照片/分享/成员随外键级联删除）并归还配额字节。
-- 仅由 supabase/enable-retention-cron.sql 注册的定时任务调用；应用角色无执行权限。
create function public.purge_expired_trees() returns bigint
language plpgsql security definer set search_path='' as $$
declare n bigint; freed bigint;
begin
  select count(*) into n from public.trees where created_at<now()-interval '30 days';
  if n=0 then return 0; end if;
  select coalesce((select sum(octet_length(private.bytes64(content->>'data'))+12) from public.trees where created_at<now()-interval '30 days'),0)
        +coalesce((select sum(octet_length(ciphertext)+12) from public.tree_photos where tree_id in (select id from public.trees where created_at<now()-interval '30 days')),0) into freed;
  delete from public.trees where created_at<now()-interval '30 days';
  update private.limits set used_bytes=greatest(0,used_bytes-freed) where id=true;
  return n;
end $$;
revoke all on function public.purge_expired_trees() from public,anon,authenticated;

-- No application objects go into Storage in this design. This private bucket is
-- intentionally closed, including authenticated users; no broad upload policy.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('tree-photos','tree-photos',false,102428,array['application/octet-stream'])
 on conflict(id) do update set public=false,file_size_limit=102428,allowed_mime_types=array['application/octet-stream'];
create policy tree_storage_deny on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id<>'tree-photos') with check(bucket_id<>'tree-photos');
commit;
