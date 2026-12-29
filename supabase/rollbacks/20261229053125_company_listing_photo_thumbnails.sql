begin;
drop function public.snote_company_listing_photo_thumbnail(uuid,uuid,uuid,uuid,text);
drop function snote_private.company_listing_photo_thumbnail(uuid,uuid,uuid,uuid,text);
notify pgrst, 'reload schema';
commit;
