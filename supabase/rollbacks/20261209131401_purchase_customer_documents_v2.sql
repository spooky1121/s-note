-- Disable only the newly added v2 RPCs. The old purchase-v1 functionality,
-- schemas and all stored encrypted customer documents remain unchanged.
-- Roll back the web release together with this access-only rollback.
begin;
revoke all on function public.snote_purchase_create_v2(uuid,text,jsonb),public.snote_purchase_read_v2(uuid),public.snote_purchase_submit_v2(text,text,uuid,jsonb,text,text,text),
 snote_purchase_private.snote_purchase_create_v2(uuid,text,jsonb),snote_purchase_private.snote_purchase_read_v2(uuid),snote_purchase_private.snote_purchase_submit_v2(text,text,uuid,jsonb,text,text,text)
 from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
