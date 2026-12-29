-- Removes only the disposable derivatives and their availability flag.
begin;
drop function public.snote_vehicle_thumbnail_save(uuid,uuid,text,text,text);
drop function public.snote_vehicle_thumbnail_read(uuid,uuid,text,text);
drop trigger vehicle_thumbnail_reset on public.zc_media;
drop table snote_private.vehicle_photo_thumbnails;
drop function snote_private.vehicle_thumbnail_mark_ready();
drop function snote_private.vehicle_thumbnail_reset();
drop function snote_private.vehicle_thumbnail_visible(uuid,uuid,text,text,bigint);
alter table public.zc_media drop column thumbnail_ready, drop column thumbnail_revision;
notify pgrst, 'reload schema';
commit;
