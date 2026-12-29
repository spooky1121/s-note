-- Private company inventory covers use the exact same actor, live session,
-- vehicle and selected source checks as the original service-only pointer.
begin;
create function snote_private.company_listing_photo_thumbnail(
  p_actor uuid,p_session uuid,p_company uuid,p_owner uuid,p_id text
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
  pointer jsonb;
  webp_base64 text;
begin
  pointer:=snote_private.company_listing_image_pointer(p_actor,p_session,p_company,p_owner,p_id,'photos');
  if pointer->>'photo' is not null then
    select replace(encode(t.webp,'base64'),chr(10),'') into webp_base64
      from snote_private.vehicle_photo_thumbnails t
      join public.zc_media m on m.company_id=t.company_id and m.owner_id=t.owner_id
        and m.id=t.id and m.file_path=t.file_path and m.thumbnail_revision=t.source_revision
      where t.company_id=p_company and t.owner_id=(pointer#>>'{photo,mediaOwnerId}')::uuid
        and t.id=pointer#>>'{photo,mediaId}' and t.file_path=pointer#>>'{photo,path}';
  end if;
  return jsonb_build_object('pointer',pointer,'webp',webp_base64);
end;
$fn$;

create function public.snote_company_listing_photo_thumbnail(
  p_actor uuid,p_session uuid,p_company uuid,p_owner uuid,p_id text
) returns jsonb language sql security invoker set search_path='' as $fn$
  select snote_private.company_listing_photo_thumbnail(p_actor,p_session,p_company,p_owner,p_id);
$fn$;
revoke all on function snote_private.company_listing_photo_thumbnail(uuid,uuid,uuid,uuid,text),
  public.snote_company_listing_photo_thumbnail(uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function snote_private.company_listing_photo_thumbnail(uuid,uuid,uuid,uuid,text),
  public.snote_company_listing_photo_thumbnail(uuid,uuid,uuid,uuid,text) to service_role;
notify pgrst, 'reload schema';
commit;
