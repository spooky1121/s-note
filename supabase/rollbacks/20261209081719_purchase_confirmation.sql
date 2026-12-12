-- Disable the new purchase-confirmation feature after rolling back its web/API
-- release. This intentionally preserves every request, completed record and
-- signature. It never drops tables, truncates data, changes RLS or touches sales.
-- Both public invoker and private guarded endpoint execution/USAGE are revoked.
-- Reapplying the forward migration restores these narrowly scoped RPC grants.
begin;
revoke all on schema snote_purchase_private from public,anon,authenticated,service_role;
revoke all on table snote_purchase_private.requests,snote_purchase_private.records,snote_purchase_private.otp_sends from public,anon,authenticated,service_role;
revoke all on sequence snote_purchase_private.otp_sends_id_seq from public,anon,authenticated,service_role;
revoke all on all functions in schema snote_purchase_private from public,anon,authenticated,service_role;
revoke all on function public.snote_purchase_create(uuid,text,jsonb),public.snote_purchase_list(text,uuid,integer),public.snote_purchase_read(uuid),public.snote_purchase_revoke(uuid),
 public.snote_purchase_info(text),public.snote_purchase_challenge(text,text,uuid,text),public.snote_purchase_delivery(uuid,text,uuid,text),public.snote_purchase_verify(text,uuid,text,text),public.snote_purchase_context(text,text),public.snote_purchase_submit(text,text,uuid,jsonb,text)
 from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
