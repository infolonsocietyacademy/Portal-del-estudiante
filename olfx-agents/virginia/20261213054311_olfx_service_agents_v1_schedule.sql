-- Virginia only: project ucmfiqvppsemplfarqme. Already applied; do not replay automatically.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('olfx-data-engine-v1','* * * * *',$job$SET statement_timeout='8s'; SET lock_timeout='1s'; SELECT private.olfx_data_engine_tick();$job$);
select cron.schedule('olfx-operations-v1','* * * * *',$job$SET statement_timeout='5s'; SET lock_timeout='1s'; SELECT private.olfx_operations_tick();$job$);
select cron.schedule('olfx-agents-log-retention-v1','17 3 * * *',$job$DELETE FROM cron.job_run_details WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname IN ('olfx-data-engine-v1','olfx-operations-v1','olfx-agents-log-retention-v1')) AND end_time < now()-interval '7 days';$job$);