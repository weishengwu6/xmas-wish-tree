-- 30 天保留期定时清理：每天凌晨 4:23 (UTC) 删除创建满 30 天的树并归还配额。
-- 在 Supabase 控制台（Dashboard → SQL Editor）以 postgres 身份运行一次即可。
-- 前提：已运行 supabase/schema.sql（新项目）或 supabase/upgrade-stable-recovery.sql（旧项目更新）。
-- 重复运行安全：extension 与 cron job 均有存在性检查。

-- Supabase 项目默认已启用 pg_cron（extensions schema）；此处确保存在。
create extension if not exists pg_cron with schema extensions;

-- 注册每日任务（名称固定，重复运行会先移除旧任务再注册，避免重复）。
do $$ begin
  if exists(select 1 from cron.job where jobname='purge-expired-trees') then
    perform cron.unschedule('purge-expired-trees');
  end if;
end $$;
select cron.schedule('purge-expired-trees', '23 4 * * *', 'select public.purge_expired_trees()');

-- 验证：应返回一行 jobname=purge-expired-trees。
select jobid, jobname, schedule from cron.job where jobname='purge-expired-trees';