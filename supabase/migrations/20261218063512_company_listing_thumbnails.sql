-- Optional representative image and explicitly requested registration/inspection
-- documents for company listings. No existing
-- vehicle/media/Storage grants, policies, records or gallery APIs are changed.
begin;

create or replace function snote_private.company_listing_thumbnail_actor(p_actor uuid,p_session uuid,p_company uuid)
returns void language plpgsql security invoker set search_path='' as $fn$
begin
  if p_company is null then raise exception 'COMPANY_THUMBNAIL_FORBIDDEN' using errcode='42501';end if;
  begin
    perform 1 from snote_operator_private.verified_session(p_actor,p_session);
  exception when insufficient_privilege then
    raise exception 'COMPANY_THUMBNAIL_FORBIDDEN' using errcode='42501';
  end;
  perform 1 from public.zc_members m where m.user_id=p_actor and m.company_id=p_company
    and m.active and m.role in('dealer','admin','accountant') for share;
  if not found then raise exception 'COMPANY_THUMBNAIL_FORBIDDEN' using errcode='42501';end if;
  perform 1 from public.zc_companies c where c.id=p_company and not exists(
    select 1 from snote_operator_private.company_state s where s.company_id=c.id and s.archived) for share;
  if not found then raise exception 'COMPANY_THUMBNAIL_FORBIDDEN' using errcode='42501';end if;
end;
$fn$;

create or replace function snote_private.company_listing_thumbnail_context(p_company uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid();session uuid;
begin
  if actor is null or auth.jwt()->>'role' is distinct from 'authenticated'
    or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' then
    raise exception 'COMPANY_THUMBNAIL_FORBIDDEN' using errcode='42501';
  end if;
  session:=snote_operator_private.claim_session();
  perform snote_private.company_listing_thumbnail_actor(actor,session,p_company);
  return jsonb_build_object('ok',true,'companyId',p_company,'actorId',actor,'sessionId',session);
end;
$fn$;

create or replace function snote_private.company_listing_image_pointer(p_actor uuid,p_session uuid,p_company uuid,p_owner uuid,p_id text,p_group text)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare car jsonb;answer jsonb;cover jsonb;cover_id text;matches integer;photo record;
begin
  perform snote_private.company_listing_thumbnail_actor(p_actor,p_session,p_company);
  if p_group is null or p_group not in('photos','registration','inspection1','inspection2')
    or p_owner is null or p_id is null or char_length(p_id) not between 1 and 200
    or btrim(p_id)='' or p_id in('.','..') or p_id~'[[:cntrl:]]' then
    raise exception 'COMPANY_THUMBNAIL_INVALID' using errcode='22023';
  end if;
  answer:=jsonb_build_object('ok',true,'companyId',p_company,'ownerId',p_owner,'id',p_id,'photo',null);
  -- Media ownership identifies the uploader, not necessarily the vehicle owner.
  -- An ambiguous company-wide car id cannot prove an image association, even if
  -- the other matching vehicle is sold. The safe list itself remains complete.
  select count(*) into matches from public.zc_datasets d cross join lateral jsonb_array_elements(
    case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)c(value)
    where d.company_id=p_company and d.dataset='cars' and d.owner_id is not null
      and d.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid
      and jsonb_typeof(c.value)='object' and jsonb_typeof(c.value->'id')='string' and c.value->>'id'=p_id;
  if matches<>1 then return answer;end if;
  select c.value into car from public.zc_datasets d cross join lateral jsonb_array_elements(
    case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)c(value)
    where d.company_id=p_company and d.dataset='cars' and d.owner_id=p_owner
      and d.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid
      and jsonb_typeof(c.value)='object' and jsonb_typeof(c.value->'id')='string' and c.value->>'id'=p_id;
  if car is null or jsonb_typeof(car->'status') is distinct from 'string'
    or (car->>'status') not in('판매중','계약중','매입진행','수리중')
    or exists(select 1 from snote_private.recycle_bin r where r.company_id=p_company
      and r.owner_id=p_owner and r.car_id=p_id and r.kind='vehicle' and r.restored_at is null) then return answer;end if;
  if p_group='photos' then
    select d.payload->p_id into cover from public.zc_datasets d where d.company_id=p_company
      and d.dataset='covers' and d.owner_id=p_owner and jsonb_typeof(d.payload)='object';
    if jsonb_typeof(cover)='string' and char_length(cover#>>'{}') between 1 and 200
      and (cover#>>'{}')!~'[[:cntrl:]]' then cover_id:=cover#>>'{}';end if;
  end if;
  with eligible as (
    select m.*,count(*) over(partition by m.id) as matching_ids
    from public.zc_media m where m.company_id=p_company and m.car_id=p_id
      and m.group_name=p_group and m.owner_id is not null
      and m.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid
      and char_length(m.id) between 1 and 200 and btrim(m.id)<>'' and m.id not in('.','..')
      and m.id!~'[[:cntrl:]]' and m.mime_type in('image/jpeg','image/png','image/webp')
      and m.file_size between 1 and 10485760 and m.created_at is not null
      and m.file_path=p_company::text||'/'||m.owner_id::text||'/'||snote_private.recycle_uri_component(p_id)
        ||'/'||snote_private.recycle_uri_component(m.id)||'.'||case m.mime_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end
      and exists(select 1 from storage.objects o where o.bucket_id='zc-vehicle-private' and o.name=m.file_path
        and (not coalesce(o.metadata?'mimetype',false) or o.metadata->'mimetype'='null'::jsonb or o.metadata->'mimetype'=to_jsonb(m.mime_type))
        and (not coalesce(o.metadata?'size',false) or o.metadata->'size'='null'::jsonb
          or (jsonb_typeof(o.metadata->'size')='number' and (o.metadata->>'size')::numeric=m.file_size)))
      and not exists(select 1 from snote_private.recycle_bin r where r.company_id=p_company
        and r.car_id=p_id and r.kind='media' and r.restored_at is null
        and (r.snapshot#>>'{media,file_path}'=m.file_path or
          (r.snapshot#>>'{media,owner_id}'=m.owner_id::text and r.snapshot#>>'{media,id}'=m.id)))
  )
  select * into photo from eligible where matching_ids=1
    order by (id=cover_id) desc nulls last,
      case when p_group<>'photos' then created_at end desc nulls last,
      case when p_group='photos' then created_at end asc nulls last,id,owner_id limit 1;
  if not found then return answer;end if;
  return answer||jsonb_build_object('photo',jsonb_build_object('mediaId',photo.id,'mediaOwnerId',photo.owner_id,
    'path',photo.file_path,'mimeType',photo.mime_type,'size',photo.file_size,
    'createdAt',to_char(photo.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')));
end;
$fn$;

create or replace function snote_private.company_listing_thumbnail_pointer(p_actor uuid,p_session uuid,p_company uuid,p_owner uuid,p_id text)
returns jsonb language sql security definer set search_path='' as $fn$
  select snote_private.company_listing_image_pointer(p_actor,p_session,p_company,p_owner,p_id,'photos');
$fn$;

create or replace function snote_private.company_listing_document_pointer(p_actor uuid,p_session uuid,p_company uuid,p_owner uuid,p_id text,p_kind text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
begin
  if p_kind is null or p_kind not in('registration','inspection1','inspection2') then
    raise exception 'COMPANY_DOCUMENT_INVALID' using errcode='22023';
  end if;
  return snote_private.company_listing_image_pointer(p_actor,p_session,p_company,p_owner,p_id,p_kind)
    ||jsonb_build_object('kind',p_kind);
end;
$fn$;

create or replace function snote_private.company_listing_documents(p_company uuid,p_owner uuid,p_id text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare scope jsonb;kind text;document jsonb;kinds text[]:=array[]::text[];
begin
  scope:=snote_private.company_listing_thumbnail_context(p_company);
  foreach kind in array array['registration','inspection1','inspection2'] loop
    document:=snote_private.company_listing_image_pointer((scope->>'actorId')::uuid,
      (scope->>'sessionId')::uuid,p_company,p_owner,p_id,kind);
    if jsonb_typeof(document->'photo')='object' then kinds:=array_append(kinds,kind);end if;
  end loop;
  return jsonb_build_object('companyId',p_company,'ownerId',p_owner,'id',p_id,'kinds',to_jsonb(kinds));
end;
$fn$;

create or replace function public.snote_company_listing_thumbnail_context(p_company uuid)
returns jsonb language sql security invoker set search_path='' as $fn$
  select snote_private.company_listing_thumbnail_context(p_company);
$fn$;
create or replace function public.snote_company_listing_thumbnail_pointer(p_actor uuid,p_session uuid,p_company uuid,p_owner uuid,p_id text)
returns jsonb language sql security invoker set search_path='' as $fn$
  select snote_private.company_listing_thumbnail_pointer(p_actor,p_session,p_company,p_owner,p_id);
$fn$;

create or replace function public.snote_company_listing_document_pointer(p_actor uuid,p_session uuid,p_company uuid,p_owner uuid,p_id text,p_kind text)
returns jsonb language sql security invoker set search_path='' as $fn$
  select snote_private.company_listing_document_pointer(p_actor,p_session,p_company,p_owner,p_id,p_kind);
$fn$;
create or replace function public.snote_company_listing_documents(p_company uuid,p_owner uuid,p_id text)
returns jsonb language sql security invoker set search_path='' as $fn$
  select snote_private.company_listing_documents(p_company,p_owner,p_id);
$fn$;

revoke all on function snote_private.company_listing_thumbnail_actor(uuid,uuid,uuid),
  snote_private.company_listing_thumbnail_context(uuid),
  snote_private.company_listing_image_pointer(uuid,uuid,uuid,uuid,text,text),
  snote_private.company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text),
  snote_private.company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text),
  snote_private.company_listing_documents(uuid,uuid,text),
  public.snote_company_listing_thumbnail_context(uuid),
  public.snote_company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text),
  public.snote_company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text),
  public.snote_company_listing_documents(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function snote_private.company_listing_thumbnail_context(uuid),public.snote_company_listing_thumbnail_context(uuid),
  snote_private.company_listing_documents(uuid,uuid,text),public.snote_company_listing_documents(uuid,uuid,text) to authenticated;
grant execute on function snote_private.company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text),public.snote_company_listing_thumbnail_pointer(uuid,uuid,uuid,uuid,text),
  snote_private.company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text),public.snote_company_listing_document_pointer(uuid,uuid,uuid,uuid,text,text) to service_role;
notify pgrst,'reload schema';
commit;
