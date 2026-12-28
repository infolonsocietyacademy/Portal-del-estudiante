SELECT cron.schedule('olfx-initial-history-background-retry','* * * * *',$job$
 SELECT private.olfx_retry_initial_history()
 WHERE EXISTS(SELECT 1 FROM private.olfx_connect_releases WHERE sequence>=5 AND enabled AND created_at<=now()-interval '5 minutes');
$job$);