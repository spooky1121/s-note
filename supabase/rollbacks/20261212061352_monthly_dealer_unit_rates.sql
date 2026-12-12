-- Disable this feature's RPCs while preserving every company's saved settings.
begin;
revoke all on function public.snote_monthly_dealer_rates_load(uuid,uuid,text),public.snote_monthly_dealer_rates_save(uuid,uuid,text,jsonb,integer) from public,anon,authenticated,service_role;
revoke all on function snote_monthly_private.load_rates(uuid,uuid,text),snote_monthly_private.save_rates(uuid,uuid,text,jsonb,integer) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
