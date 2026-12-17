-- Rollback: removes only the photo additions. Signed records stay intact; stored photos are deleted with the table.
begin;
drop function if exists public.snote_purchase_read_document(uuid,text);
drop function if exists public.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb);
drop function if exists snote_purchase_private.snote_purchase_read_document(uuid,text);
drop function if exists snote_purchase_private.snote_purchase_submit_v3(text,text,uuid,jsonb,text,text,text,jsonb);
drop table if exists snote_purchase_private.documents;
notify pgrst,'reload schema';
commit;
