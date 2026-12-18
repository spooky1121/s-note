-- Restore the previous app/API assets before removing company image/document RPCs.
-- Existing vehicles, images, Storage objects, policies and v2.385 listing RPCs
-- remain unchanged. No original business data is deleted.
begin;
revoke all on function public.snote_company_listing_thumbnail_context(uuid),
  public.snote_company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text),
  snote_private.company_listing_thumbnail_context(uuid),
  snote_private.company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text),
  snote_private.company_listing_thumbnail_actor(uuid,uuid,uuid),
  snote_private.company_listing_image_pointer(uuid,uuid,uuid,uuid,text,text),
  snote_private.company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text),
  snote_private.company_listing_documents(uuid,uuid,text),
  public.snote_company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text),
  public.snote_company_listing_documents(uuid,uuid,text) from public,anon,authenticated,service_role;
drop function public.snote_company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text);
drop function public.snote_company_listing_documents(uuid,uuid,text);
drop function public.snote_company_listing_thumbnail_context(uuid);
drop function public.snote_company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text);
drop function snote_private.company_listing_thumbnail_context(uuid);
drop function snote_private.company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text);
drop function snote_private.company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text);
drop function snote_private.company_listing_documents(uuid,uuid,text);
drop function snote_private.company_listing_image_pointer(uuid,uuid,uuid,uuid,text,text);
drop function snote_private.company_listing_thumbnail_actor(uuid,uuid,uuid);
notify pgrst,'reload schema';
commit;
