-- Rollback of the photo additions. Refuses to run once any customer photo is stored,
-- so collected evidence is never dropped by a rollback. Signed records are untouched.
begin;
do $$begin
 if to_regclass('snote_purchase_private.documents') is not null and exists(select 1 from snote_purchase_private.documents) then
  raise exception 'snote_purchase_private.documents holds customer photos; export or remove them deliberately before rolling back';
 end if;
end$$;
drop function if exists public.snote_purchase_read_document(uuid,text);
drop function if exists public.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb,jsonb);
drop function if exists snote_purchase_private.snote_purchase_read_document(uuid,text);
drop function if exists snote_purchase_private.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb,jsonb);
drop table if exists snote_purchase_private.documents;
notify pgrst,'reload schema';
commit;
