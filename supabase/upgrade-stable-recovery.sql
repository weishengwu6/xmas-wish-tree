-- Existing installations: run in Supabase SQL Editor to update recovery and the two-tree limit.
-- Replaces the RPC only. Existing trees, hashes, invitations and content are preserved.
-- Synced with supabase/schema.sql public.tree_api (drift is checked by tests/database.test.mjs).
begin;
create or replace function public.tree_api(op text,p jsonb default '{}'::jsonb) returns jsonb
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

-- 保留期清理：删除创建满 30 天的树（照片/分享/成员随外键级联删除）并归还配额字节。
-- 仅由 supabase/enable-retention-cron.sql 注册的定时任务调用；应用角色无执行权限。
create or replace function public.purge_expired_trees() returns bigint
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
commit;
