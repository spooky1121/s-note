begin;

-- Add a distinct status command to the existing versioned share boundary.
-- No historical payloads, public wrappers, ACLs, RLS, publications or ledgers
-- are rewritten. Generic shared edits keep their original field allowlist.
do $status_guard$
declare actual_md5 text;
begin
 select md5(prosrc) into actual_md5 from pg_catalog.pg_proc where oid='snote_private.vehicle_share_v2(text,uuid,uuid,text,text,uuid,integer,jsonb,text,jsonb)'::regprocedure;
 if actual_md5 is null or actual_md5 not in('396e820a2e7c3856fc043d66be3e75cb','809840477b23f762256a2af4c9ada4c9') then raise exception 'SHARED_VEHICLE_FUNCTION_CHANGED' using errcode='55000';end if;
 select md5(prosrc) into actual_md5 from pg_catalog.pg_proc where oid=to_regprocedure('snote_private.shared_vehicle_status_date(text,boolean)');
 if actual_md5 is not null and actual_md5<>'1bd32614b5f3822cb971a1b09aa91d40' then raise exception 'SHARED_STATUS_HELPER_CHANGED' using errcode='55000';end if;
 select md5(prosrc) into actual_md5 from pg_catalog.pg_proc where oid=to_regprocedure('snote_private.shared_vehicle_sale_interest(uuid,uuid,jsonb)');
 if actual_md5 is not null and actual_md5<>'b5bfb31b4a975756445430e8df9ef6e2' then raise exception 'SHARED_STATUS_HELPER_CHANGED' using errcode='55000';end if;
end;
$status_guard$;

-- Closed helpers run only inside the existing authorized vehicle RPC.
-- They do not grant dataset, profile, customer or payment-account access.
create or replace function snote_private.shared_vehicle_status_date(p_value text,p_inventory boolean)
returns date language plpgsql immutable security invoker set search_path='' as $$
declare parts text[];result date;
begin
 if p_value is null or length(p_value)>10 then return null;end if;
 if p_inventory then
  parts:=regexp_match(p_value,'^([0-9]{4})[-/.]([0-9]{1,2})[-/.]([0-9]{1,2})$');
 else
  parts:=regexp_match(p_value,'^([0-9]{4})-([0-9]{2})-([0-9]{2})$');
 end if;
 if parts is null or parts[1]::integer<(case when p_inventory then 1900 else 1 end) then return null;end if;
 begin result:=make_date(parts[1]::integer,parts[2]::integer,parts[3]::integer);
 exception when datetime_field_overflow or invalid_datetime_format then return null;end;
 return result;
end;$$;

create or replace function snote_private.shared_vehicle_sale_interest(p_company uuid,p_owner uuid,p_car jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare loan numeric;rate numeric;amount numeric;days integer;start_day date;end_day date;start_text text;end_text text;lender text;
 raw text;value jsonb;prior jsonb;principal double precision;scaled double precision;rounded_rate numeric;rates jsonb;fallback jsonb;snapshot jsonb;costs jsonb;unit_factor numeric;frozen boolean:=false;
 trim_chars text:=E'\t\n\f\r '||U&'\000B\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 if jsonb_typeof(p_car) is distinct from 'object' or p_car->>'status' is distinct from '판매완료' then return p_car;end if;
 unit_factor:=case when p_car->>'moneyUnit'='KRW' then 1 else 10000 end;
 value:=p_car->'inventoryLoan';raw:=btrim(coalesce(value#>>'{}',''),trim_chars);
 if value is null or value='null'::jsonb or raw='' then loan:=0;
 elsif jsonb_typeof(value) not in('number','string') or length(raw)>100 or raw!~'^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then return p_car;
 else
  begin loan:=raw::numeric*unit_factor;exception when numeric_value_out_of_range or invalid_text_representation then return p_car;end;
  if unit_factor=10000 then loan:=round(loan);end if;
 end if;
 if loan<0 or loan>1000000000000 or loan<>trunc(loan) then return p_car;end if;
 if p_car?'inventoryStartedAt' then
  if jsonb_typeof(p_car->'inventoryStartedAt') is distinct from 'string' or coalesce(p_car->>'inventoryStartedAt','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return p_car;end if;
  start_day:=snote_private.shared_vehicle_status_date(p_car->>'inventoryStartedAt',true);
  if start_day is null then return p_car;end if;
 else start_day:=snote_private.shared_vehicle_status_date(p_car->>'purchaseAt',true);end if;
 start_text:=coalesce(to_char(start_day,'YYYY-MM-DD'),'');end_text:=p_car->>'soldAt';
 end_day:=snote_private.shared_vehicle_status_date(end_text,true);
 if jsonb_typeof(p_car->'inventoryLender')='string' then lender:=btrim(p_car->>'inventoryLender',trim_chars);
 elsif not(p_car?'inventoryLender') or p_car->'inventoryLender'='null'::jsonb then lender:='';
 else return p_car;end if;
 if loan=0 then rate:=0;days:=0;amount:=0;
 else
  if start_day is null or end_day is null or end_day<start_day or lender='' then return p_car;end if;
  prior:=p_car->'inventoryInterestSnapshot';
  -- A matching previously finalized source-owner snapshot has the same
  -- precedence as the browser calculator. Never trust a caller snapshot.
  if jsonb_typeof(prior)='object' and prior->'version'='1'::jsonb
   and (prior->'finalized'='true'::jsonb or not(prior?'finalized'))
   and prior->>'lender'=lender and prior->>'end'=end_text
   and snote_private.shared_vehicle_status_date(prior->>'start',true)=start_day then
   principal:=null;
   if jsonb_typeof(prior->'principalWon')='number' then
    begin principal:=(prior->>'principalWon')::double precision;exception when numeric_value_out_of_range then principal:=null;end;
   elsif not(prior?'principalWon') or prior->'principalWon'='null'::jsonb then
    raw:=btrim(coalesce(prior->>'principalManwon',''),trim_chars);
    if jsonb_typeof(prior->'principalManwon') in('number','string') and length(raw)<=100 and raw~'^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then
     begin
      scaled:=raw::double precision*10000::double precision;
      principal:=floor(scaled)+case when scaled-floor(scaled)>=0.5::double precision then 1 else 0 end;
     exception when numeric_value_out_of_range or invalid_text_representation then principal:=null;end;
    end if;
   end if;
   if principal=loan::double precision then frozen:=true;value:=prior->'annualRate';else value:=null;end if;
  else value:=null;end if;
  if not frozen then
   -- Stabilize the two authoritative rate sources while calculating. Rate
   -- saves lock the profile row; company settings writes lock their dataset.
   perform 1 from public.zc_datasets where company_id=p_company and dataset='finance_limits' and owner_id='00000000-0000-0000-0000-000000000000'::uuid for share;
   select p.rates into rates from snote_dealer_rate_private.profiles p where p.company_id=p_company and p.user_id=p_owner for share;
   fallback:=snote_dealer_rate_private.company_fallback(p_company)->'rates';
   if rates?lender then value:=rates->lender;else value:=fallback->lender;end if;
  end if;
  raw:=btrim(coalesce(value#>>'{}',''),trim_chars);
  if jsonb_typeof(value) not in('number','string') or raw='' or length(raw)>100 or raw!~'^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then return p_car;end if;
  begin rate:=raw::numeric;exception when numeric_value_out_of_range or invalid_text_representation then return p_car;end;
  if rate<0 or rate>100 then return p_car;end if;
  days:=end_day-start_day;
  -- Math.round uses the binary Number product for historical snapshot rates,
  -- which may have more than four decimals. Test the fraction explicitly;
  -- PostgreSQL round(float8) uses a different rule at exact half boundaries.
  begin scaled:=rate::double precision*10000::double precision;
  exception when numeric_value_out_of_range then scaled:=0;end;
  rounded_rate:=floor(scaled)::numeric+case when scaled-floor(scaled)>=0.5::double precision then 1 else 0 end;
  -- Match BigInt((principal * rounded four-place rate * days + denom/2)
  -- / denom), with a single rounding to won and no intermediate rounding.
  amount:=floor((loan*rounded_rate*days+182500000)/365000000);
  if amount<0 or amount>1000000000000 then return p_car;end if;
 end if;
 costs:=p_car->'costs';
 if costs is null or costs='null'::jsonb then costs:='{}'::jsonb;
 elsif jsonb_typeof(costs)<>'object' then return p_car;end if;
 snapshot:=jsonb_build_object('version',1,'finalized',true,'lender',lender,'annualRate',rate,'start',start_text,'end',end_text,'days',days,'amountWon',amount)
  ||case when unit_factor=1 then jsonb_build_object('principalWon',loan) else jsonb_build_object('principalManwon',loan/10000) end;
 return p_car||jsonb_build_object('costs',costs||jsonb_build_object('inventoryInterest',amount/unit_factor),'inventoryInterestSnapshot',snapshot);
end;$$;

revoke all on function snote_private.shared_vehicle_status_date(text,boolean) from public,anon,authenticated,service_role;
revoke all on function snote_private.shared_vehicle_sale_interest(uuid,uuid,jsonb) from public,anon,authenticated,service_role;

create or replace function snote_private.vehicle_share_v2(p_action text,p_company uuid,p_owner uuid,p_car text,p_email text,p_target uuid,p_expected integer,p_patch jsonb,p_permission text,p_access jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=snote_private.share_actor();v_member public.zc_members;v_owner boolean;v_target uuid;v_row public.zc_datasets;v_car jsonb;v_result jsonb;v_key text;v_value jsonb;v_safe jsonb;v_patch jsonb;v_share snote_private.vehicle_shares;v_recipient_company uuid;v_memo text;v_memo_units bigint;v_memo_controls boolean;v_access jsonb;v_mode text;v_before_mode text;v_request uuid;v_odometer text;v_distance numeric;v_sale_day date;v_purchase_day date;v_sale_won numeric;
  v_format_trim text:=U&'\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
 v_fields text[]:=array['id','model','make','year','yearMonth','plate','vin','mileage','color','buy','sell','purchaseAt','status','inventoryLoan','inventoryLender','costs','customCosts','customCostLabels','repairItems','fuel','transmission','category','moneyUnit','vehicleMemo','parkingLocation','registrationFormat'];
 v_edit text[]:=array['model','make','year','yearMonth','plate','vin','mileage','color','buy','sell','purchaseAt','vehicleMemo','parkingLocation','registrationFormat'];
begin
 if v_actor is null then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if p_action is null or p_action not in('incoming','grant','revoke','outgoing','permissions','update','status','read','media','delete') then raise exception 'INVALID_ACTION' using errcode='22023';end if;
 select * into v_member from public.zc_members where user_id=v_actor and active and role in ('dealer','admin');
 if not found then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if p_action in('grant','permissions') then
  if p_permission is null or p_permission not in('read','edit','delete','all') then raise exception 'INVALID_PERMISSION' using errcode='22023';end if;
 elsif p_permission is not null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 if p_action='delete' then
  if p_patch is null or jsonb_typeof(p_patch)<>'object' then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  if (select count(*) from jsonb_object_keys(p_patch))<>1 or jsonb_typeof(p_patch->'requestId') is distinct from 'string' or coalesce(p_patch->>'requestId','')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  if p_access is not null then perform snote_private.vehicle_share_assert_access_shape(p_access);end if;
  return snote_private.shared_vehicle_trash(p_company,p_owner,p_car,p_expected,(p_patch->>'requestId')::uuid,(p_access->>'invitationId')::uuid,(p_access->>'version')::integer);
 end if;
 if p_action='incoming' then
  select coalesce(jsonb_agg(item order by item->>'sharedAt' desc),'[]') into v_result from (
   select jsonb_build_object('companyId',s.company_id,'ownerId',s.owner_id,'carId',s.car_id,'ownerName',m.display_name,'sharedAt',s.created_at,'state',s.state,'invitationId',s.invitation_id,'version',s.version,'model',c->>'model','plate',c->>'plate','permission',s.permission,'canRead',true,'canEdit',s.permission in('edit','all'),'canDelete',s.permission in('delete','all'),'nativeAccess',false,'apiVersion',2) item
   from snote_private.vehicle_shares s join public.zc_members m on m.user_id=s.owner_id and m.company_id=s.company_id and m.active
   join public.zc_datasets d on d.company_id=s.company_id and d.owner_id=s.owner_id and d.dataset='cars'
   cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)c
   where s.recipient_id=v_actor and s.state='accepted' and snote_private.share_member(s.recipient_id,s.recipient_company_id) and snote_private.share_member(s.owner_id,s.company_id) and snote_private.share_vehicle_owner(s.company_id,s.car_id)=s.owner_id and c->>'id'=s.car_id limit 1000
  )x;return v_result;
 end if;
 if p_company is null or p_owner is null or p_car is null or length(p_car) not between 1 and 200 then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
 v_owner:=exists(select 1 from public.zc_members m where m.user_id=v_actor and m.company_id=p_company and m.active and m.role in('dealer','admin') and (v_actor=p_owner or m.role='admin'));
 perform snote_private.recycle_lock(p_company);
 perform snote_private.share_actor();
 select * into v_member from public.zc_members where user_id=v_actor and active and role in('dealer','admin');
 if not found or (select count(*) from public.zc_members where user_id=v_actor and active and role in('dealer','admin'))<>1 or not snote_private.share_member(v_actor,v_member.company_id) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 v_owner:=exists(select 1 from public.zc_members m where m.user_id=v_actor and m.company_id=p_company and m.active and m.role in('dealer','admin') and(v_actor=p_owner or m.role='admin'));
 if not snote_private.share_member(p_owner,p_company) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if not v_owner and not exists(select 1 from snote_private.vehicle_shares where company_id=p_company and owner_id=p_owner and car_id=p_car and recipient_id=v_actor and state='accepted' and snote_private.share_member(recipient_id,recipient_company_id)) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if p_action in ('grant','revoke','outgoing','permissions') and not v_owner then raise exception 'FORBIDDEN' using errcode='42501';end if;
 -- Serialize a shared edit with the existing owner CAS write, never replace an unrelated car.
 select * into v_row from public.zc_datasets where company_id=p_company and owner_id=p_owner and dataset='cars' for update;
 if not found or jsonb_typeof(v_row.payload)<>'array' then raise exception 'CAR_NOT_FOUND';end if;
 perform snote_private.share_actor();
 select * into v_member from public.zc_members where user_id=v_actor and active and role in('dealer','admin');
 if not found or (select count(*) from public.zc_members where user_id=v_actor and active and role in('dealer','admin'))<>1 or not snote_private.share_member(v_actor,v_member.company_id) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 v_owner:=exists(select 1 from public.zc_members m where m.user_id=v_actor and m.company_id=p_company and m.active and m.role in('dealer','admin') and(v_actor=p_owner or m.role='admin'));
 if not v_owner and not exists(select 1 from snote_private.vehicle_shares where company_id=p_company and owner_id=p_owner and car_id=p_car and recipient_id=v_actor and state='accepted' and snote_private.share_member(recipient_id,recipient_company_id)) then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select c into v_car from jsonb_array_elements(v_row.payload)c where c->>'id'=p_car;
 if v_car is null or (select count(*) from jsonb_array_elements(v_row.payload)c where c->>'id'=p_car)<>1 then raise exception 'CAR_NOT_FOUND';end if;
 if snote_private.share_vehicle_owner(p_company,p_car) is distinct from p_owner then raise exception 'AMBIGUOUS_CAR' using errcode='40001';end if;
 v_access:=snote_private.vehicle_share_access(p_company,p_owner,p_car);
 -- Native membership can change while waiting for locks; never reuse the pre-lock privilege.
 v_owner:=(v_access->>'nativeAccess')::boolean;
 if p_action in('grant','revoke','outgoing','permissions') and not v_owner then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if not v_owner then
  if p_action in('update','status') and p_access is null then raise exception 'SHARE_ACCESS_REQUIRED' using errcode='42501';end if;
  if p_access is not null then perform snote_private.vehicle_share_assert_access_shape(p_access);
   if (p_access->>'invitationId')::uuid is distinct from (v_access->>'invitationId')::uuid or (p_access->>'version')::integer is distinct from (v_access->>'version')::integer then raise exception 'SHARE_ACCESS_CHANGED' using errcode='40001';end if;
  end if;
  if p_action in('update','status') and not(v_access->>'canEdit')::boolean then raise exception 'FORBIDDEN' using errcode='42501';end if;
 end if;
 if p_action='grant' then
  if p_email is null or length(p_email)>254 or p_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_EMAIL' using errcode='22023';end if;
  select u.id,m.company_id into v_target,v_recipient_company from auth.users u join public.zc_members m on m.user_id=u.id and m.active and m.role in ('dealer','admin') where lower(u.email)=lower(btrim(p_email)) and snote_private.share_member(u.id,m.company_id) order by m.company_id limit 1;
  if v_target is null then raise exception 'DEALER_NOT_FOUND';end if;
  if p_target is not null and v_target is distinct from p_target then raise exception 'RECIPIENT_CHANGED' using errcode='40001';end if;
  if v_target=p_owner then raise exception 'SELF_SHARE' using errcode='22023';end if;
  if (select count(*) from snote_private.vehicle_shares where company_id=p_company and owner_id=p_owner and car_id=p_car)>=30 and not exists(select 1 from snote_private.vehicle_shares where company_id=p_company and owner_id=p_owner and car_id=p_car and recipient_id=v_target) then raise exception 'SHARE_LIMIT';end if;
  insert into snote_private.vehicle_shares(company_id,owner_id,car_id,recipient_id,created_by,recipient_company_id,state,permission) values(p_company,p_owner,p_car,v_target,v_actor,v_recipient_company,'pending',p_permission) on conflict do nothing;
  select * into v_share from snote_private.vehicle_shares where company_id=p_company and owner_id=p_owner and car_id=p_car and recipient_id=v_target;
  if v_share.permission is distinct from p_permission then raise exception 'SHARE_ACCESS_CHANGED' using errcode='40001';end if;
  insert into public.zc_audit(company_id,actor_id,entity,item_key,action) values(p_company,v_actor,'vehicle_share',p_car,'grant:'||v_target);
  return jsonb_build_object('ok',true,'apiVersion',2,'recipientId',v_target,'invitationId',v_share.invitation_id,'version',v_share.version,'state',v_share.state,'permission',v_share.permission);
 elsif p_action='revoke' then
  delete from snote_private.vehicle_shares where company_id=p_company and owner_id=p_owner and car_id=p_car and recipient_id=p_target;
  insert into public.zc_audit(company_id,actor_id,entity,item_key,action) values(p_company,v_actor,'vehicle_share',p_car,'revoke:'||p_target);
  return jsonb_build_object('ok',true,'apiVersion',2);
 elsif p_action='outgoing' then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.recipient_id,'email',u.email,'name',m.display_name,'createdAt',s.created_at,'invitationId',s.invitation_id,'version',s.version,'state',s.state,'respondedAt',s.responded_at,'permission',s.permission,'canRead',true,'canEdit',s.permission in('edit','all'),'canDelete',s.permission in('delete','all'),'nativeAccess',false,'apiVersion',2) order by s.created_at),'[]') into v_result from snote_private.vehicle_shares s join auth.users u on u.id=s.recipient_id left join public.zc_members m on m.user_id=s.recipient_id and m.company_id=s.recipient_company_id where s.company_id=p_company and s.owner_id=p_owner and s.car_id=p_car;return v_result;
 elsif p_action='permissions' then
  if p_target is null then raise exception 'INVALID_REQUEST' using errcode='22023';end if;
  perform snote_private.vehicle_share_assert_access_shape(p_access);
  select * into v_share from snote_private.vehicle_shares where company_id=p_company and owner_id=p_owner and car_id=p_car and recipient_id=p_target for update;
  if not found or v_share.invitation_id is distinct from (p_access->>'invitationId')::uuid or v_share.version is distinct from (p_access->>'version')::integer or (p_expected is not null and p_expected<>v_share.version) then raise exception 'SHARE_ACCESS_CHANGED' using errcode='40001';end if;
  if not snote_private.share_member(v_share.recipient_id,v_share.recipient_company_id) then raise exception 'FORBIDDEN' using errcode='42501';end if;
  if v_share.permission<>p_permission then
   if v_share.version=2147483647 then raise exception 'SHARE_ACCESS_CHANGED' using errcode='40001';end if;
   v_before_mode:=v_share.permission;
   update snote_private.vehicle_shares set permission=p_permission,version=version+1 where invitation_id=v_share.invitation_id returning * into v_share;
   if v_share.state='pending' then
    update snote_private.vehicle_notifications set read_at=null where recipient_id=p_target and share_invitation_id=v_share.invitation_id and event_type='share_invitation';
   elsif v_share.state='accepted' then
    insert into snote_private.vehicle_notifications(company_id,owner_id,car_id,recipient_id,actor_id,car_label,changes,money_unit,event_type,share_invitation_id)
    values(p_company,p_owner,p_car,p_target,v_actor,left(concat_ws(' · ',v_car->>'model',v_car->>'plate'),300),jsonb_build_array(jsonb_build_object('field','sharePermission','before',v_before_mode,'after',p_permission)),coalesce(v_car->>'moneyUnit','legacy'),'changed',v_share.invitation_id);
   end if;
   insert into public.zc_audit(company_id,actor_id,entity,item_key,action) values(p_company,v_actor,'vehicle_share',p_car,'permission:'||p_target||':'||p_permission);
  end if;
  return jsonb_build_object('ok',true,'apiVersion',2,'recipientId',p_target,'invitationId',v_share.invitation_id,'version',v_share.version,'state',v_share.state,'permission',v_share.permission);
 elsif p_action='status' then
  if p_expected is null or v_row.revision<>p_expected then raise exception 'CONFLICT' using errcode='40001';end if;
  if p_patch is null or jsonb_typeof(p_patch) is distinct from 'object' or octet_length(p_patch::text)>1000 then raise exception 'INVALID_STATUS_PATCH' using errcode='22023';end if;
  if jsonb_typeof(p_patch->'status') is distinct from 'string' or p_patch->>'status' not in('판매중','계약중','판매완료') then raise exception 'INVALID_STATUS' using errcode='22023';end if;
  -- This action changes an active vehicle's state. Reopening/cancelling a
  -- completed sale and trashing a vehicle remain separate owner workflows.
  if v_car->>'status'='판매완료' then raise exception 'INVALID_STATUS_TRANSITION' using errcode='22023';end if;
  if p_patch->>'status'='판매완료' then
   if (select count(*) from jsonb_object_keys(p_patch))<>3 or not(p_patch?&array['status','soldAt','soldPrice']) then raise exception 'INVALID_STATUS_PATCH' using errcode='22023';end if;
   v_sale_day:=case when jsonb_typeof(p_patch->'soldAt')='string' then snote_private.shared_vehicle_status_date(p_patch->>'soldAt',false) end;
   if v_sale_day is null then raise exception 'SALE_DATE_INVALID' using errcode='22023';end if;
   v_purchase_day:=case when jsonb_typeof(v_car->'purchaseAt')='string' then snote_private.shared_vehicle_status_date(v_car->>'purchaseAt',false) end;
   if v_purchase_day is not null and v_sale_day<v_purchase_day then raise exception 'SALE_DATE_BEFORE_PURCHASE' using errcode='22023';end if;
   if jsonb_typeof(p_patch->'soldPrice') is distinct from 'number' then raise exception 'SALE_PRICE_REQUIRED' using errcode='22023';end if;
   v_sale_won:=(p_patch->>'soldPrice')::numeric*case when v_car->>'moneyUnit'='KRW' then 1 else 10000 end;
   if v_sale_won<=0 or v_sale_won>1000000000000 or v_sale_won<>trunc(v_sale_won) then raise exception 'SALE_PRICE_INVALID' using errcode='22023';end if;
   v_car:=snote_private.shared_vehicle_sale_interest(p_company,p_owner,v_car||p_patch);
  else
   if (select count(*) from jsonb_object_keys(p_patch))<>1 then raise exception 'INVALID_STATUS_PATCH' using errcode='22023';end if;
   if p_patch->>'status'='계약중' and v_car->>'status' is distinct from '계약중' then
    p_patch:=p_patch||jsonb_build_object('contractAt',to_char(clock_timestamp() at time zone 'Asia/Seoul','YYYY-MM-DD'));
   end if;
   v_car:=v_car||p_patch;
  end if;
  -- Terminal calculation may wait for a rate-row lock. Recheck membership,
  -- native authority and the invitation ticket again after those waits.
  perform snote_private.share_actor();
  select * into v_member from public.zc_members where user_id=v_actor and active and role in('dealer','admin');
  if not found or (select count(*) from public.zc_members where user_id=v_actor and active and role in('dealer','admin'))<>1 or not snote_private.share_member(v_actor,v_member.company_id) then raise exception 'FORBIDDEN' using errcode='42501';end if;
  v_access:=snote_private.vehicle_share_access(p_company,p_owner,p_car);
  v_owner:=(v_access->>'nativeAccess')::boolean;
  if not v_owner then
   if p_access is null then raise exception 'SHARE_ACCESS_REQUIRED' using errcode='42501';end if;
   perform snote_private.vehicle_share_assert_access_shape(p_access);
   if (p_access->>'invitationId')::uuid is distinct from (v_access->>'invitationId')::uuid or (p_access->>'version')::integer is distinct from (v_access->>'version')::integer then raise exception 'SHARE_ACCESS_CHANGED' using errcode='40001';end if;
   if not(v_access->>'canEdit')::boolean then raise exception 'FORBIDDEN' using errcode='42501';end if;
  end if;
  if octet_length(v_car::text)>1000000 then raise exception 'INVALID_PATCH';end if;
  update public.zc_datasets set payload=(select jsonb_agg(case when c->>'id'=p_car then v_car else c end order by ord) from jsonb_array_elements(v_row.payload) with ordinality as a(c,ord)),revision=revision+1,updated_at=now(),updated_by=v_actor where company_id=p_company and owner_id=p_owner and dataset='cars' returning * into v_row;
  insert into public.zc_audit(company_id,actor_id,entity,item_key,action) values(p_company,v_actor,'vehicle_share',p_car,'status:'||(p_patch->>'status'));
 elsif p_action='update' then
  if p_expected is null or v_row.revision<>p_expected then raise exception 'CONFLICT' using errcode='40001';end if;
  if jsonb_typeof(p_patch)<>'object' or p_patch is null or octet_length(p_patch::text)>10000 then raise exception 'INVALID_PATCH' using errcode='22023';end if;
  for v_key,v_value in select * from jsonb_each(p_patch) loop
   if not(v_key=any(v_edit)) then raise exception 'FIELD_FORBIDDEN' using errcode='42501';end if;
   if v_key in ('buy','sell','mileage') then
    if jsonb_typeof(v_value)<>'number' or (v_value#>>'{}')::numeric<0 or (v_value#>>'{}')::numeric>900000000000 then raise exception 'INVALID_NUMBER' using errcode='22023';end if;
    if v_key='mileage' and (v_value#>>'{}')::numeric<>trunc((v_value#>>'{}')::numeric) then raise exception 'INVALID_NUMBER' using errcode='22023';end if;
    if v_key in ('buy','sell') and ((v_car->>'moneyUnit'='KRW' and (v_value#>>'{}')::numeric<>trunc((v_value#>>'{}')::numeric)) or (coalesce(v_car->>'moneyUnit','')<>'KRW' and (v_value#>>'{}')::numeric*10000<>trunc((v_value#>>'{}')::numeric*10000))) then raise exception 'INVALID_NUMBER' using errcode='22023';end if;
   elsif v_key='yearMonth' then
    if jsonb_typeof(v_value)='null' or v_value='""'::jsonb then
     p_patch:=jsonb_set(p_patch,array[v_key],'null'::jsonb);
    elsif jsonb_typeof(v_value)<>'string' or (v_value#>>'{}')!~'^[0-9]{4}-(0[1-9]|1[0-2])$' or left(v_value#>>'{}',4) not between '1970' and '2035' then
     raise exception 'INVALID_YEAR_MONTH' using errcode='22023';
    end if;
   elsif v_key='registrationFormat' then
    if jsonb_typeof(v_value)<>'string' then raise exception 'INVALID_REGISTRATION_FORMAT' using errcode='22023';end if;
    -- Keep this distinct from model/category/year. Match the browser's NFC,
    -- whitespace trim and 200 UTF-16-unit single-line registration field.
    -- C0/DEL characters are not removed by the trim set, so they are rejected.
    v_memo:=normalize(btrim(v_value#>>'{}',v_format_trim),NFC);
    select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0),
           coalesce(bool_or(ascii(ch) between 1 and 31 or ascii(ch)=127),false)
      into v_memo_units,v_memo_controls
      from regexp_split_to_table(v_memo,'') as chars(ch) where ch<>'';
    if v_memo_units>200 or v_memo_controls then raise exception 'INVALID_REGISTRATION_FORMAT' using errcode='22023';end if;
    p_patch:=jsonb_set(p_patch,array[v_key],to_jsonb(v_memo));
   elsif v_key='parkingLocation' then
    if jsonb_typeof(v_value)<>'string' then raise exception 'INVALID_PARKING_LOCATION' using errcode='22023';end if;
    -- Match the single-line browser field: 60 UTF-16 units, no controls.
    -- Keep an empty string valid so an authorized editor can clear a location.
    v_memo:=v_value#>>'{}';
    select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0),
           coalesce(bool_or(ascii(ch) between 1 and 31 or ascii(ch)=127),false)
      into v_memo_units,v_memo_controls
      from regexp_split_to_table(v_memo,'') as chars(ch) where ch<>'';
    if v_memo_units>60 or v_memo_controls then raise exception 'INVALID_PARKING_LOCATION' using errcode='22023';end if;
   elsif v_key='vehicleMemo' then
    if jsonb_typeof(v_value)<>'string' then raise exception 'INVALID_VEHICLE_MEMO' using errcode='22023';end if;
    -- The browser maxlength counts UTF-16 units. Supplementary characters count
    -- twice here as well; only line-ending normalization changes the text.
    v_memo:=replace(replace(v_value#>>'{}',E'\r\n',E'\n'),E'\r',E'\n');
    select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0),
           coalesce(bool_or(ascii(ch) between 1 and 8 or ascii(ch) in(11,12,127) or ascii(ch) between 14 and 31),false)
      into v_memo_units,v_memo_controls
      from regexp_split_to_table(v_memo,'') as chars(ch) where ch<>'';
    if v_memo_units>2000 or v_memo_controls then raise exception 'INVALID_VEHICLE_MEMO' using errcode='22023';end if;
    p_patch:=jsonb_set(p_patch,array[v_key],to_jsonb(v_memo));
   elsif jsonb_typeof(v_value)<>'string' or length(v_value#>>'{}')>200 then raise exception 'INVALID_TEXT' using errcode='22023';end if;
  end loop;
  -- Validate the final year/month together after all caller fields pass.
  -- An older year-only client may change the year; clear its now-stale month.
  if p_patch ? 'yearMonth' then
   if jsonb_typeof(p_patch->'yearMonth')='string' and left(p_patch->>'yearMonth',4) is distinct from coalesce(p_patch->>'year',v_car->>'year') then
    raise exception 'INVALID_YEAR_MONTH' using errcode='22023';
   end if;
  elsif p_patch ? 'year' and v_car ? 'yearMonth' and left(v_car->>'yearMonth',4) is distinct from (p_patch->>'year') then
   p_patch:=jsonb_set(p_patch,array['yearMonth'],'null'::jsonb);
  end if;
  -- The external edit allowlist remains mileage-only. Owner forms store km;
  -- synchronize its alias only after every caller-supplied field is validated.
  if p_patch ? 'mileage' then p_patch:=jsonb_set(p_patch,array['km'],p_patch->'mileage');end if;
  v_car:=v_car||p_patch;
  if octet_length((v_car)::text)>1000000 then raise exception 'INVALID_PATCH';end if;
  update public.zc_datasets set payload=(select jsonb_agg(case when c->>'id'=p_car then v_car else c end order by ord) from jsonb_array_elements(v_row.payload) with ordinality as a(c,ord)),revision=revision+1,updated_at=now(),updated_by=v_actor where company_id=p_company and owner_id=p_owner and dataset='cars' returning * into v_row;
  insert into public.zc_audit(company_id,actor_id,entity,item_key,action) values(p_company,v_actor,'vehicle_share',p_car,'edit');
 elsif p_action not in ('read','media') then raise exception 'INVALID_ACTION' using errcode='22023';
 end if;
 if p_action='media' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',file_path,'group',group_name,'name',original_name)),'[]') into v_result from public.zc_media where company_id=p_company and car_id=p_car and group_name in ('photos','registration','inspection1','inspection2');return v_result;
 end if;
 select coalesce(jsonb_object_agg(key,value),'{}') into v_safe from jsonb_each(v_car) where key=any(v_fields);
 -- Add only checked scalar sale facts to the existing redacted vehicle. Older
 -- owner JSON may contain arbitrary objects under these previously hidden keys.
 foreach v_key in array array['contractAt','soldAt'] loop
  if jsonb_typeof(v_car->v_key)='string' and snote_private.shared_vehicle_status_date(v_car->>v_key,false) is not null then
   v_safe:=v_safe||jsonb_build_object(v_key,v_car->v_key);
  end if;
 end loop;
 if jsonb_typeof(v_car->'soldPrice')='number' then
  v_sale_won:=(v_car->>'soldPrice')::numeric;
  if v_sale_won>0 and v_sale_won<=1000000000000 then
   v_sale_won:=v_sale_won*case when v_car->>'moneyUnit'='KRW' then 1 else 10000 end;
   if v_sale_won<=1000000000000 and v_sale_won=trunc(v_sale_won) then v_safe:=v_safe||jsonb_build_object('soldPrice',v_car->'soldPrice');end if;
  end if;
 end if;
 -- Only expose a bounded scalar from older owner JSON. Reading canonicalizes
 -- the response, never the stored vehicle or its revision/attached documents.
 v_safe:=v_safe-'registrationFormat';
 if jsonb_typeof(v_car->'registrationFormat')='string' then
  v_memo:=normalize(btrim(v_car->>'registrationFormat',v_format_trim),NFC);
  select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0),
         coalesce(bool_or(ascii(ch) between 1 and 31 or ascii(ch)=127),false)
    into v_memo_units,v_memo_controls
    from regexp_split_to_table(v_memo,'') as chars(ch) where ch<>'';
  if v_memo_units<=200 and not v_memo_controls then
   v_safe:=v_safe||jsonb_build_object('registrationFormat',v_memo);
  end if;
 end if;
 -- Owner JSON may predate validation; only expose a well-formed month that
 -- agrees with its year, never arbitrary structured or oversized metadata.
 v_safe:=v_safe-'yearMonth';
 if jsonb_typeof(v_car->'yearMonth')='string' and (v_car->>'yearMonth')~'^[0-9]{4}-(0[1-9]|1[0-2])$' and left(v_car->>'yearMonth',4) between '1970' and '2035' and left(v_car->>'yearMonth',4)=(v_car->>'year') then
  v_safe:=v_safe||jsonb_build_object('yearMonth',v_car->'yearMonth');
 end if;
 -- Owner JSON can be written by older clients. Do not share structured,
 -- overlong or multiline parking metadata from an otherwise valid vehicle.
 v_safe:=v_safe-'parkingLocation';
 if jsonb_typeof(v_car->'parkingLocation')='string' then
  v_memo:=v_car->>'parkingLocation';
  select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0),
         coalesce(bool_or(ascii(ch) between 1 and 31 or ascii(ch)=127),false)
    into v_memo_units,v_memo_controls
    from regexp_split_to_table(v_memo,'') as chars(ch) where ch<>'';
  if v_memo_units<=60 and not v_memo_controls then
   v_safe:=v_safe||jsonb_build_object('parkingLocation',v_memo);
  end if;
 end if;
 -- Only bounded basic vehicle labels are added to the existing redacted view.
 -- Never project arbitrary owner/customer/financial objects into a shared car.
 for v_key,v_value in select key,value from jsonb_each(v_car) where key in('group','generation','grade','subgrade','extra') loop
  if jsonb_typeof(v_value)='string' and length(v_value#>>'{}')<=200 then
   v_safe:=jsonb_set(v_safe,array[v_key],v_value);
  end if;
 end loop;
 -- Owner data uses km (including comma-formatted strings); older cars use
 -- mileage. Canonicalize the response only, without touching data or revision.
 v_safe:=v_safe-'km'-'mileage';
 foreach v_key in array array['km','mileage'] loop
  v_value:=v_car->v_key;
  v_odometer:=btrim(v_value#>>'{}');
  if jsonb_typeof(v_value) in('number','string') and length(v_odometer) between 1 and 32 then
   if (jsonb_typeof(v_value)='number' and v_odometer~'^[0-9]+([.]0+)?$')
      or (jsonb_typeof(v_value)='string' and (v_odometer~'^[0-9]+$' or v_odometer~'^[0-9]{1,3}(,[0-9]{3})+$')) then
    v_distance:=replace(v_odometer,',','')::numeric;
    if v_distance>=0 and v_distance<=900000000000 and v_distance=trunc(v_distance) then
     v_safe:=v_safe||jsonb_build_object('km',v_distance,'mileage',v_distance);
     exit;
    end if;
   end if;
  end if;
 end loop;
 return jsonb_build_object('car',v_safe,'revision',v_row.revision)||v_access;
end;$$;

commit;
