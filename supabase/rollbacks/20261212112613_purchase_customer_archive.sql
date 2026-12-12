begin;
-- Disable new archive APIs and restore the previous list implementation.
-- Keep columns, archive flags, canonical records, signatures and all data.
do $purchase_archive_guard$
declare item record;actual_md5 text;
begin
 for item in select * from(values
 ('snote_purchase_private.snote_purchase_list(text,uuid,integer)',array['29f9b63ebb05f3532e7d5184da708397','dc72e86c4ce8bf234839c8c80cda80aa']::text[]),
 ('snote_purchase_private.snote_purchase_list_archive(text,uuid,integer,boolean)',array['a3e5024301f7625464125b3eecb56375']::text[]),
 ('snote_purchase_private.snote_purchase_archive(uuid,boolean,integer)',array['c66bbe2970608b2db27000a08402df99']::text[]),
 ('public.snote_purchase_list_archive(text,uuid,integer,boolean)',array['0b52fb2a5642bb79a5d2bc77a9794556']::text[]),
 ('public.snote_purchase_archive(uuid,boolean,integer)',array['a2d96b877f2d597b794f8a44eeeb3b2d']::text[])
 ) expected(signature,hashes) loop
  select md5(prosrc) into actual_md5 from pg_catalog.pg_proc where oid=to_regprocedure(item.signature);
  if actual_md5 is not null and not(actual_md5=any(item.hashes)) then raise exception 'PURCHASE_ARCHIVE_FUNCTION_CHANGED' using errcode='55000';end if;
 end loop;
end;
$purchase_archive_guard$;

create or replace function snote_purchase_private.snote_purchase_list(p_status text default 'completed',p_cursor uuid default null,p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.zc_members:=snote_purchase_private.staff();items jsonb;rows_json jsonb:='[]';next_cursor uuid;cursor_at timestamptz;cursor_id uuid;row_value record;total integer:=0;
begin
 if p_status is null or p_status not in('all','completed','pending') or p_limit is null or p_limit not between 1 and 30 then return snote_purchase_private.failure('VALIDATION_ERROR','목록 조건을 확인해 주세요.');end if;
 if p_cursor is not null then
  select coalesce(c.submitted_at,q.created_at),coalesce(c.id,q.id) into cursor_at,cursor_id
  from snote_purchase_private.requests q left join snote_purchase_private.records c on c.source_request_id=q.id
  where q.company_id=m.company_id and q.owner_id=m.user_id and coalesce(c.id,q.id)=p_cursor
   and(p_status='all' or(p_status='completed' and c.id is not null) or(p_status='pending' and c.id is null and q.revoked_at is null and q.expires_at>clock_timestamp()));
  if not found then return snote_purchase_private.failure('VALIDATION_ERROR','목록의 다음 위치를 확인해 주세요.');end if;
 end if;
 for row_value in
  select snote_purchase_private.summary(q,c,false) value,coalesce(c.id,q.id) item_id
  from snote_purchase_private.requests q left join snote_purchase_private.records c on c.source_request_id=q.id
  where q.company_id=m.company_id and q.owner_id=m.user_id
   and(p_status='all' or(p_status='completed' and c.id is not null) or(p_status='pending' and c.id is null and q.revoked_at is null and q.expires_at>clock_timestamp()))
   and(p_cursor is null or(coalesce(c.submitted_at,q.created_at),coalesce(c.id,q.id))<(cursor_at,cursor_id))
  order by coalesce(c.submitted_at,q.created_at) desc,coalesce(c.id,q.id) desc limit p_limit+1
 loop
  total:=total+1;if total>p_limit then exit;end if;
  rows_json:=rows_json||jsonb_build_array(row_value.value);next_cursor:=row_value.item_id;
 end loop;
 return jsonb_build_object('ok',true,'records',rows_json,'nextCursor',case when total>p_limit then next_cursor else null end);
end;$$;

revoke all on function snote_purchase_private.snote_purchase_list_archive(text,uuid,integer,boolean),snote_purchase_private.snote_purchase_archive(uuid,boolean,integer),public.snote_purchase_list_archive(text,uuid,integer,boolean),public.snote_purchase_archive(uuid,boolean,integer) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
