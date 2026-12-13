-- Applied in Virginia only. Do not replay automatically.
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
CREATE INDEX IF NOT EXISTS olfx_mt5_waiting_fifo_v1 ON public.olon_own_accounts (agent_id,updated_at,id) WHERE platform='mt5' AND status='waiting' AND admin_deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS olfx_mt5_active_due_v1 ON public.olon_own_accounts (agent_id,last_sync_at,id) WHERE platform='mt5' AND status='active' AND admin_deleted_at IS NULL AND last_sync_at IS NOT NULL;