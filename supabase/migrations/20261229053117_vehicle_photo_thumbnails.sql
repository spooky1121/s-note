-- A derivative is never a second vehicle attachment. The realtime metadata
-- query sees a boolean only. The caller's original photo permissions still apply.
begin;

alter table public.zc_media add column thumbnail_ready boolean not null default false,
  add column thumbnail_revision bigint not null default 0;

create table snote_private.vehicle_photo_thumbnails (
  company_id uuid not null,
  owner_id uuid not null,
  id text not null,
  file_path text not null,
  webp bytea not null,
  source_revision bigint not null,
  primary key (company_id, owner_id, id, source_revision),
  foreign key (company_id, owner_id, id) references public.zc_media(company_id, owner_id, id)
    on update cascade on delete cascade,
  -- 400 x 250 WebP. The RIFF payload length is stored little-endian. Canvas
  -- encoders can produce a plain VP8, an extended VP8X or a lossless VP8L.
  check (octet_length(webp) between 30 and 65536
    and substring(webp from 1 for 4) = decode('52494646','hex')
    and substring(webp from 7 for 2) = decode('0000','hex')
    and get_byte(webp,4) + 256 * get_byte(webp,5) = octet_length(webp)-8
    and substring(webp from 9 for 7) = decode('57454250565038','hex')
    and case get_byte(webp,15)
      when 32 then substring(webp from 24 for 7) = decode('9d012a9001fa00','hex')
      when 88 then (get_byte(webp,20) & 2) = 0 and substring(webp from 25 for 6) = decode('8f0100f90000','hex')
      when 76 then substring(webp from 21 for 4) = decode('2f8f413e','hex') and get_byte(webp,24) in (0,16)
      else false end)
);
alter table snote_private.vehicle_photo_thumbnails enable row level security;
revoke all on snote_private.vehicle_photo_thumbnails from public, anon, authenticated, service_role;

-- Security invoker keeps the current session, company and vehicle-sharing
-- policies on *both* the metadata and its private Storage object in force.
create function snote_private.vehicle_thumbnail_visible(p_company uuid,p_owner uuid,p_id text,p_path text,p_revision bigint)
returns boolean language sql stable security invoker set search_path='' as $fn$
  select exists (
    select 1 from public.zc_media m
      join storage.objects o on o.bucket_id='zc-vehicle-private' and o.name=m.file_path
      where m.company_id=p_company and m.owner_id=p_owner and m.id=p_id
        and m.thumbnail_revision=p_revision and m.file_path=p_path and m.group_name='photos'
  );
$fn$;
create policy vehicle_thumbnail_read on snote_private.vehicle_photo_thumbnails
  for select to authenticated using (
    snote_private.vehicle_thumbnail_visible(company_id,owner_id,id,file_path,source_revision)
  );
create policy vehicle_thumbnail_save on snote_private.vehicle_photo_thumbnails
  for insert to authenticated with check (
    owner_id=(select auth.uid()) and exists (
      select 1 from public.zc_members m
      where m.company_id=vehicle_photo_thumbnails.company_id and m.user_id=(select auth.uid())
        and m.active and m.role in ('dealer','admin')
    ) and snote_private.vehicle_thumbnail_visible(company_id,owner_id,id,file_path,source_revision)
  );
grant select, insert on snote_private.vehicle_photo_thumbnails to authenticated;

-- Restoring an old JSON snapshot can bring back a stale true or a missing
-- field. A new source row always starts without a derivative.
create function snote_private.vehicle_thumbnail_reset()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
  -- Bind each derivative to one source revision. Even moving the file back
  -- to its former path cannot reactivate that earlier image. Source removal
  -- cascades to every revision through the parent foreign key.
  if tg_op='UPDATE' then
    if (old.company_id,old.owner_id,old.id,old.car_id,old.file_path,old.group_name) is not distinct from
       (new.company_id,new.owner_id,new.id,new.car_id,new.file_path,new.group_name) then
      new.thumbnail_revision:=old.thumbnail_revision;
      return new;
    end if;
    new.thumbnail_revision:=old.thumbnail_revision+1;
  else
    new.thumbnail_revision:=0;
  end if;
  new.thumbnail_ready:=false;
  return new;
end;
$fn$;
create trigger vehicle_thumbnail_reset
before insert or update of company_id,owner_id,id,car_id,file_path,group_name,thumbnail_revision on public.zc_media
for each row execute function snote_private.vehicle_thumbnail_reset();

-- The flag and bytes commit together. If the exact source disappeared or was
-- replaced during generation, fail the derivative transaction only.
create function snote_private.vehicle_thumbnail_mark_ready()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
  update public.zc_media set thumbnail_ready=true
    where company_id=new.company_id and owner_id=new.owner_id and id=new.id
      and thumbnail_revision=new.source_revision and file_path=new.file_path and group_name='photos';
  if not found then raise exception 'VEHICLE_PHOTO_CHANGED' using errcode='40001'; end if;
  return new;
end;
$fn$;
create trigger vehicle_thumbnail_mark_ready after insert on snote_private.vehicle_photo_thumbnails
for each row execute function snote_private.vehicle_thumbnail_mark_ready();

create function public.snote_vehicle_thumbnail_save(p_company uuid,p_owner uuid,p_id text,p_path text,p_webp text)
returns boolean language plpgsql security invoker set search_path='' as $fn$
declare
  image bytea;
begin
  if p_webp is null or octet_length(p_webp) not between 40 and 87384
    or p_owner is distinct from auth.uid() then return false; end if;
  image:=decode(p_webp,'base64');
  insert into snote_private.vehicle_photo_thumbnails(company_id,owner_id,id,file_path,webp,source_revision)
    select p_company,p_owner,p_id,p_path,image,m.thumbnail_revision
    from public.zc_media m where m.company_id=p_company and m.owner_id=p_owner
      and m.id=p_id and m.file_path=p_path and m.group_name='photos'
    on conflict (company_id,owner_id,id,source_revision) do nothing;
  if found then return true; end if;
  -- Immutable derivatives make late retries safe.
  return exists (select 1 from snote_private.vehicle_photo_thumbnails t
    where t.company_id=p_company and t.owner_id=p_owner and t.id=p_id and t.file_path=p_path and t.webp=image);
exception when invalid_parameter_value or check_violation or insufficient_privilege then
  return false;
end;
$fn$;

create function public.snote_vehicle_thumbnail_read(p_company uuid,p_owner uuid,p_id text,p_path text)
returns text language sql stable security invoker set search_path='' as $fn$
  select replace(encode(t.webp,'base64'),chr(10),'') from snote_private.vehicle_photo_thumbnails t
    where t.company_id=p_company and t.owner_id=p_owner and t.id=p_id and t.file_path=p_path;
$fn$;

revoke all on function snote_private.vehicle_thumbnail_reset(), snote_private.vehicle_thumbnail_mark_ready(),
  snote_private.vehicle_thumbnail_visible(uuid,uuid,text,text,bigint),
  public.snote_vehicle_thumbnail_save(uuid,uuid,text,text,text),
  public.snote_vehicle_thumbnail_read(uuid,uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function snote_private.vehicle_thumbnail_visible(uuid,uuid,text,text,bigint),
  public.snote_vehicle_thumbnail_save(uuid,uuid,text,text,text),
  public.snote_vehicle_thumbnail_read(uuid,uuid,text,text) to authenticated;

notify pgrst, 'reload schema';
commit;
