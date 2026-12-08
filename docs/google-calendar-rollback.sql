-- Project SQL Editor / postgres only. No DROP, no calendar-event deletion,
-- and no writes to vehicles, contracts, customers, accounting, or old schedules.
begin;
select public.snote_google_calendar_configure_cron(false);
update snote_google_calendar_private.connections
set enabled=false,status='paused',revision=revision+1,updated_at=clock_timestamp();
update snote_google_calendar_private.sync_queue
set pending=false,lease_token=null,leased_until=null,updated_at=clock_timestamp();
update snote_google_calendar_private.webhook_channels set active=false;
update snote_google_calendar_private.oauth_states
set completed_at=coalesce(completed_at,clock_timestamp()),error_code='INTEGRATION_PAUSED',pkce_cipher='{}'
where completed_at is null;
commit;

-- Then restore the previous Cloudflare/Edge application deployment. Keep all
-- private tables/mappings/token envelopes for controlled cleanup or resumption.
-- Never drop the source schedule table or reset operating data. Re-enabling
-- connections is an explicit owner operation after a compatible app is restored.
