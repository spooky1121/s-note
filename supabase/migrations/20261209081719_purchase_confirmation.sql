-- Independent purchase confirmations. Existing sales intake, customer, vehicle,
-- identity and signature functions are read/reused only; no legacy data changes.
begin;

create schema if not exists snote_purchase_private;
revoke all on schema snote_purchase_private from public,anon,authenticated,service_role;

create table if not exists snote_purchase_private.requests(
 id uuid primary key default pg_catalog.gen_random_uuid(),
 company_id uuid not null references public.zc_companies(id) on delete cascade,
 owner_id uuid not null,
 request_key uuid not null,
 purpose text not null default 'purchase_confirmation' check(purpose='purchase_confirmation'),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=2048),
 snapshot_hash text not null check(snapshot_hash~'^[a-f0-9]{64}$'),
 phone text not null check(phone~'^(010[0-9]{8}|01[16789][0-9]{7,8})$'),
 company_name text not null,owner_name text not null,
 token_hash text not null unique check(token_hash~'^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),expires_at timestamptz not null,
 delivery_status text not null default 'pending' check(delivery_status in('pending','sent','failed','unknown')),
 challenge_id uuid,otp_hash text check(otp_hash is null or otp_hash~'^[a-f0-9]{64}$'),otp_expires_at timestamptz,
 otp_delivery_status text not null default 'none' check(otp_delivery_status in('none','pending','sent','failed','unknown')),
 otp_attempts integer not null default 0 check(otp_attempts between 0 and 5),
 otp_send_count integer not null default 0 check(otp_send_count between 0 and 5),last_otp_sent_at timestamptz,
 session_hash text check(session_hash is null or session_hash~'^[a-f0-9]{64}$'),session_expires_at timestamptz,verified_at timestamptz,
 submitted_at timestamptz,revoked_at timestamptz,
 unique(company_id,owner_id,request_key),unique(id,company_id,owner_id),
 check(snapshot->>'phone'=phone),check(expires_at>created_at and expires_at<=created_at+interval '24 hours'),
 check(otp_expires_at is null or otp_expires_at<=expires_at),
 check(session_expires_at is null or session_expires_at<=expires_at),
 check(submitted_at is null or revoked_at is null)
);
create table if not exists snote_purchase_private.records(
 id uuid primary key default pg_catalog.gen_random_uuid(),
 source_request_id uuid not null unique,company_id uuid not null references public.zc_companies(id) on delete cascade,owner_id uuid not null,
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=2048),
 snapshot_hash text not null check(snapshot_hash~'^[a-f0-9]{64}$'),company_name text not null,owner_name text not null,
 submission_id uuid not null,session_hash text not null check(session_hash~'^[a-f0-9]{64}$'),
 consent_version text not null check(consent_version='purchase-v1'),
 signature jsonb not null check(jsonb_typeof(signature)='object' and octet_length(signature::text)<=65536),
 verified_at timestamptz not null,submitted_at timestamptz not null,
 unique(company_id,owner_id,submission_id),
 foreign key(source_request_id,company_id,owner_id) references snote_purchase_private.requests(id,company_id,owner_id) deferrable initially deferred
);
create table if not exists snote_purchase_private.otp_sends(
 id bigint generated always as identity primary key,request_id uuid not null references snote_purchase_private.requests(id) on delete cascade,
 challenge_id uuid not null unique,phone_hash text not null check(phone_hash~'^[a-f0-9]{64}$'),created_at timestamptz not null default clock_timestamp()
);
create index if not exists snote_purchase_request_owner_created on snote_purchase_private.requests(company_id,owner_id,created_at desc,id desc);
create index if not exists snote_purchase_request_actor_rate on snote_purchase_private.requests(owner_id,created_at);
create index if not exists snote_purchase_record_owner_submitted on snote_purchase_private.records(company_id,owner_id,submitted_at desc,id desc);
create index if not exists snote_purchase_otp_phone_created on snote_purchase_private.otp_sends(phone_hash,created_at);
alter table snote_purchase_private.requests enable row level security;
alter table snote_purchase_private.records enable row level security;
alter table snote_purchase_private.otp_sends enable row level security;
revoke all on table snote_purchase_private.requests,snote_purchase_private.records,snote_purchase_private.otp_sends from public,anon,authenticated,service_role;
revoke all on sequence snote_purchase_private.otp_sends_id_seq from public,anon,authenticated,service_role;

create or replace function snote_purchase_private.failure(p_code text,p_message text,p_retry integer default null)
returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('ok',false,'code',p_code,'message',p_message,'retryAfter',case when p_retry is not null then greatest(1,p_retry) end));
$$;
create or replace function snote_purchase_private.service()
returns void language plpgsql stable set search_path='' as $$
begin
 if coalesce(nullif(auth.jwt()->>'role',''),nullif(current_setting('request.jwt.claim.role',true),''),'')<>'service_role' then
  raise exception 'FORBIDDEN' using errcode='42501';
 end if;
end;$$;
create or replace function snote_purchase_private.lock_scope(p_company uuid,p_owner uuid)
returns public.zc_members language plpgsql set search_path='' as $$
declare m public.zc_members;
begin
 if p_company is null or p_owner is null then return null;end if;
 -- The same company lock order as the existing account/recycle subsystem.
 perform snote_private.recycle_lock(p_company);
 select member.* into m from public.zc_members member join auth.users u on u.id=member.user_id
 where member.user_id=p_owner and member.company_id=p_company and member.active and member.role in('dealer','admin')
 and u.email_confirmed_at is not null and u.deleted_at is null and(u.banned_until is null or u.banned_until<=clock_timestamp())
 and(select count(*) from public.zc_members x where x.user_id=p_owner and x.active)=1 for share of member,u;
 if not found then return null;end if;return m;
end;$$;
create or replace function snote_purchase_private.staff()
returns public.zc_members language plpgsql set search_path='' as $$
declare a uuid:=snote_private.share_actor();m public.zc_members;
begin
 select * into m from public.zc_members where user_id=a and active and role in('dealer','admin');
 if not found then raise exception 'FORBIDDEN' using errcode='42501';end if;
 m:=snote_purchase_private.lock_scope(m.company_id,a);
 if m.user_id is null then raise exception 'FORBIDDEN' using errcode='42501';end if;return m;
end;$$;
create or replace function snote_purchase_private.valid_text(p_value text,p_limit integer)
returns boolean language sql immutable set search_path='' as $$
 select p_value is not null and coalesce((select sum(case when ascii(ch)>65535 then 2 else 1 end)<=p_limit
  and not bool_or(ascii(ch) between 1 and 31 or ascii(ch)=127) from regexp_split_to_table(p_value,'') chars(ch) where ch<>''),true);
$$;
create or replace function snote_purchase_private.snapshot(p_value jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare k text;n text;p text;phone text;amount numeric;
begin
 if p_value is null or jsonb_typeof(p_value)<>'object' or octet_length(p_value::text)>2048
 or not(p_value ?& array['customerName','plate','amountWon','phone']) then return null;end if;
 for k in select jsonb_object_keys(p_value) loop
  if k not in('customerName','plate','amountWon','phone') then return null;end if;
 end loop;
 if jsonb_typeof(p_value->'customerName')<>'string' or jsonb_typeof(p_value->'plate')<>'string'
 or jsonb_typeof(p_value->'phone')<>'string' or jsonb_typeof(p_value->'amountWon')<>'number' then return null;end if;
 if not snote_purchase_private.valid_text(p_value->>'customerName',60) or not snote_purchase_private.valid_text(p_value->>'plate',60) then return null;end if;
 n:=normalize(btrim(p_value->>'customerName'),NFC);
 p:=upper(regexp_replace(normalize(p_value->>'plate',NFKC),'[[:space:]-]','','g'));
 phone:=p_value->>'phone';amount:=(p_value->>'amountWon')::numeric;
 if n='' or not snote_purchase_private.valid_text(n,60) or p!~'^[A-Z0-9가-힣]{4,20}$' or p!~'[0-9]'
 or phone!~'^(010[0-9]{8}|01[16789][0-9]{7,8})$' or amount<1 or amount>1000000000000 or amount<>trunc(amount) then return null;end if;
 return jsonb_build_object('customerName',n,'plate',p,'amountWon',amount::bigint,'phone',phone);
end;$$;
create or replace function snote_purchase_private.lock_request(p_token_hash text)
returns snote_purchase_private.requests language plpgsql set search_path='' as $$
declare r snote_purchase_private.requests;m public.zc_members;
begin
 if p_token_hash is null or p_token_hash!~'^[a-f0-9]{64}$' then return null;end if;
 select * into r from snote_purchase_private.requests where token_hash=p_token_hash;
 if not found then return null;end if;
 m:=snote_purchase_private.lock_scope(r.company_id,r.owner_id);if m.user_id is null then return null;end if;
 select * into r from snote_purchase_private.requests where id=r.id and token_hash=p_token_hash for update;
 if not found then return null;end if;return r;
end;$$;
create or replace function snote_purchase_private.request_error(p_row snote_purchase_private.requests,p_pending boolean default true)
returns jsonb language plpgsql set search_path='' as $$
begin
 if p_row.id is null then return snote_purchase_private.failure('INVALID_LINK','매입 확인 링크를 확인해 주세요.');end if;
 if p_row.revoked_at is not null then return snote_purchase_private.failure('REVOKED','취소된 매입 확인 링크입니다.');end if;
 if p_pending and p_row.submitted_at is not null then return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 확인을 마친 요청입니다.');end if;
 if p_row.submitted_at is null and p_row.expires_at<=clock_timestamp() then return snote_purchase_private.failure('EXPIRED','매입 확인 링크의 사용 기한이 지났습니다.');end if;
 return null;
end;$$;
create or replace function snote_purchase_private.summary(p_request snote_purchase_private.requests,p_record snote_purchase_private.records,p_full boolean default false)
returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb;state text;
begin
 state:=case when p_record.id is not null then 'completed' when p_request.revoked_at is not null then 'revoked'
  when p_request.expires_at<=clock_timestamp() then 'expired' else 'pending' end;
 result:=jsonb_build_object('id',coalesce(p_record.id,p_request.id),'requestId',p_request.id,'customerName',p_request.snapshot->>'customerName',
  'plate',p_request.snapshot->>'plate','amountWon',p_request.snapshot->'amountWon','phone',p_request.phone,
  'companyName',p_request.company_name,'ownerName',p_request.owner_name,'status',state,'createdAt',p_request.created_at,
  'expiresAt',p_request.expires_at,'deliveryStatus',p_request.delivery_status,'revokedAt',p_request.revoked_at,
  'submittedAt',p_record.submitted_at,'consentVersion',p_record.consent_version);
 if p_full and p_record.id is not null then
  result:=result||jsonb_build_object('signature',p_record.signature,'proof',jsonb_build_object('version',1,'purpose','purchase_confirmation',
   'consentVersion',p_record.consent_version,'verifiedAt',p_record.verified_at,'signedAt',p_record.submitted_at,
   'snapshotHash',p_record.snapshot_hash,'submissionId',p_record.submission_id));
 end if;return result;
end;$$;

create or replace function snote_purchase_private.snote_purchase_create(p_request_id uuid,p_token_hash text,p_snapshot jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.zc_members:=snote_purchase_private.staff();r snote_purchase_private.requests;s jsonb;at timestamptz:=clock_timestamp();total integer;first_at timestamptz;company_name text;
begin
 s:=snote_purchase_private.snapshot(p_snapshot);
 if p_request_id is null or p_token_hash is null or p_token_hash!~'^[a-f0-9]{64}$' or s is null then
  return snote_purchase_private.failure('VALIDATION_ERROR','성명, 차량번호, 매매금액과 휴대전화 번호를 확인해 주세요.');end if;
 select * into r from snote_purchase_private.requests where company_id=m.company_id and owner_id=m.user_id and request_key=p_request_id for update;
 if found then
  if r.snapshot is distinct from s then return snote_purchase_private.failure('REQUEST_REUSED','이미 사용한 요청입니다. 새 요청으로 다시 진행해 주세요.');end if;
  return jsonb_build_object('ok',true,'id',r.id,'created',false,'expiresAt',r.expires_at,'status',case when r.submitted_at is not null then 'completed' when r.revoked_at is not null then 'revoked' when r.expires_at<=at then 'expired' else 'pending' end,'deliveryStatus',r.delivery_status,'companyName',r.company_name,'ownerName',r.owner_name);
 end if;
 select count(*),min(created_at) into total,first_at from snote_purchase_private.requests where owner_id=m.user_id and created_at>at-interval '1 hour';
 if total>=20 then return snote_purchase_private.failure('RATE_LIMITED','매입 확인 요청이 많습니다. 잠시 후 다시 시도해 주세요.',ceil(extract(epoch from(first_at+interval '1 hour'-at)))::integer);end if;
 if exists(select 1 from snote_purchase_private.requests where token_hash=p_token_hash) then return snote_purchase_private.failure('VALIDATION_ERROR','새 확인 링크를 다시 요청해 주세요.');end if;
 select left(name,200) into company_name from public.zc_companies where id=m.company_id;
 insert into snote_purchase_private.requests(company_id,owner_id,request_key,snapshot,snapshot_hash,phone,company_name,owner_name,token_hash,created_at,expires_at)
 values(m.company_id,m.user_id,p_request_id,s,encode(sha256(convert_to(s::text,'UTF8')),'hex'),s->>'phone',company_name,left(coalesce(m.display_name,''),200),p_token_hash,at,at+interval '24 hours') returning * into r;
 return jsonb_build_object('ok',true,'id',r.id,'created',true,'expiresAt',r.expires_at,'status','pending','deliveryStatus',r.delivery_status,'companyName',r.company_name,'ownerName',r.owner_name);
end;$$;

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
create or replace function snote_purchase_private.snote_purchase_read(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.zc_members:=snote_purchase_private.staff();r snote_purchase_private.requests;c snote_purchase_private.records;
begin
 select * into c from snote_purchase_private.records where id=p_id and company_id=m.company_id and owner_id=m.user_id;
 if not found then return snote_purchase_private.failure('FORBIDDEN','확인 자료를 조회할 수 없습니다.');end if;
 select * into r from snote_purchase_private.requests where id=c.source_request_id and company_id=m.company_id and owner_id=m.user_id;
 if not found then return snote_purchase_private.failure('FORBIDDEN','확인 자료를 조회할 수 없습니다.');end if;
 return jsonb_build_object('ok',true,'record',snote_purchase_private.summary(r,c,true));
end;$$;
create or replace function snote_purchase_private.snote_purchase_revoke(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.zc_members:=snote_purchase_private.staff();r snote_purchase_private.requests;
begin
 select * into r from snote_purchase_private.requests where id=p_id and company_id=m.company_id and owner_id=m.user_id for update;
 if not found then return snote_purchase_private.failure('FORBIDDEN','취소할 요청을 확인할 수 없습니다.');end if;
 if r.submitted_at is not null then return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 확인을 마친 자료는 변경하지 않았습니다.');end if;
 update snote_purchase_private.requests set revoked_at=coalesce(revoked_at,clock_timestamp()),otp_hash=null,otp_expires_at=null,session_hash=null,session_expires_at=null where id=r.id returning * into r;
 return jsonb_build_object('ok',true,'id',r.id,'revokedAt',r.revoked_at);
end;$$;

create or replace function snote_purchase_private.snote_purchase_info(p_token_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r,false);if e is not null then return e;end if;
 return jsonb_build_object('ok',true,'status',case when r.submitted_at is not null then 'completed' else 'pending' end,
  'companyName',r.company_name,'ownerName',r.owner_name,'phoneMasked',left(r.phone,3)||'-****-'||right(r.phone,4),'expiresAt',r.expires_at,'submittedAt',r.submitted_at);
end;$$;
create or replace function snote_purchase_private.snote_purchase_challenge(p_token_hash text,p_phone text,p_challenge_id uuid,p_otp_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;at timestamptz;expiry timestamptz;v_phone_hash text;total integer;first_at timestamptz;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r);if e is not null then return e;end if;
 if p_phone is null or p_phone<>r.phone or p_challenge_id is null or p_otp_hash is null or p_otp_hash!~'^[a-f0-9]{64}$' then return snote_purchase_private.failure('VALIDATION_ERROR','문자를 받은 휴대전화 번호를 정확히 입력해 주세요.');end if;
 if r.challenge_id=p_challenge_id or exists(select 1 from snote_purchase_private.otp_sends where challenge_id=p_challenge_id) then return snote_purchase_private.failure('INVALID_CODE','새 인증번호를 요청해 주세요.');end if;
 v_phone_hash:=encode(sha256(convert_to(r.phone,'UTF8')),'hex');
 -- Share the existing phone mutex and count existing sales reservations too.
 perform pg_advisory_xact_lock(hashtextextended('snote-intake:phone:'||v_phone_hash,0));at:=clock_timestamp();
 e:=snote_purchase_private.request_error(r);if e is not null then return e;end if;
 if r.otp_send_count>=5 then return snote_purchase_private.failure('LOCKED','이 링크의 인증번호 발송 한도를 초과했습니다. 새 링크를 요청해 주세요.');end if;
 if r.last_otp_sent_at>at-interval '60 seconds' then return snote_purchase_private.failure('RATE_LIMITED','인증번호는 60초 후 다시 요청할 수 있습니다.',ceil(extract(epoch from(r.last_otp_sent_at+interval '60 seconds'-at)))::integer);end if;
 select count(*),min(created_at) into total,first_at from(
  select created_at from snote_purchase_private.otp_sends where otp_sends.phone_hash=v_phone_hash and created_at>at-interval '1 hour'
  union all select created_at from public.snote_customer_intake_otp_sends where snote_customer_intake_otp_sends.phone_hash=v_phone_hash and created_at>at-interval '1 hour'
 ) sends;
 if total>=10 then return snote_purchase_private.failure('RATE_LIMITED','이 휴대전화의 인증번호 발송 요청이 많습니다. 잠시 후 다시 시도해 주세요.',ceil(extract(epoch from(first_at+interval '1 hour'-at)))::integer);end if;
 expiry:=least(at+interval '5 minutes',r.expires_at);
 insert into snote_purchase_private.otp_sends(request_id,challenge_id,phone_hash,created_at) values(r.id,p_challenge_id,v_phone_hash,at);
 update snote_purchase_private.requests set challenge_id=p_challenge_id,otp_hash=p_otp_hash,otp_expires_at=expiry,otp_delivery_status='pending',
  otp_attempts=0,otp_send_count=otp_send_count+1,last_otp_sent_at=at,session_hash=null,session_expires_at=null,verified_at=null where id=r.id;
 return jsonb_build_object('ok',true,'id',r.id,'phone',r.phone,'challengeId',p_challenge_id,'expiresAt',expiry,'retryAfter',60);
end;$$;
create or replace function snote_purchase_private.snote_purchase_delivery(p_id uuid,p_kind text,p_challenge_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;token_hash text;
begin
 perform snote_purchase_private.service();
 if p_kind is null or p_kind not in('invitation','otp') or p_status is null or p_status not in('sent','failed','unknown') then return snote_purchase_private.failure('VALIDATION_ERROR','발송 상태를 확인해 주세요.');end if;
 select requests.token_hash into token_hash from snote_purchase_private.requests where id=p_id;
 r:=snote_purchase_private.lock_request(token_hash);e:=snote_purchase_private.request_error(r);if e is not null then return e;end if;
 if p_kind='invitation' then
  if p_challenge_id is not null then return snote_purchase_private.failure('VALIDATION_ERROR','발송 상태를 확인해 주세요.');end if;
  if r.delivery_status=p_status then return jsonb_build_object('ok',true);end if;
  if r.delivery_status<>'pending' and not(r.delivery_status='sent' and p_status='unknown') then return snote_purchase_private.failure('VALIDATION_ERROR','이미 처리한 발송 상태입니다.');end if;
  update snote_purchase_private.requests set delivery_status=p_status where id=r.id;return jsonb_build_object('ok',true);
 end if;
 if p_challenge_id is null or r.challenge_id is distinct from p_challenge_id then return snote_purchase_private.failure('INVALID_CODE','현재 인증 요청을 확인해 주세요.');end if;
 if r.otp_delivery_status=p_status then return jsonb_build_object('ok',true);end if;
 if r.otp_delivery_status<>'pending' and not(r.otp_delivery_status='sent' and p_status='unknown') then return snote_purchase_private.failure('INVALID_CODE','이미 처리한 인증 요청입니다.');end if;
 if p_status='sent' and(r.otp_hash is null or r.otp_expires_at<=clock_timestamp()) then
  update snote_purchase_private.requests set otp_delivery_status='unknown',otp_hash=null,otp_expires_at=null,session_hash=null,session_expires_at=null,verified_at=null where id=r.id;
  return snote_purchase_private.failure('INVALID_CODE','인증번호 사용 기한이 지났습니다.');
 end if;
 update snote_purchase_private.requests set otp_delivery_status=p_status,
  otp_hash=case when p_status='sent' then otp_hash else null end,otp_expires_at=case when p_status='sent' then otp_expires_at else null end,
  session_hash=case when p_status='sent' then session_hash else null end,session_expires_at=case when p_status='sent' then session_expires_at else null end,
  verified_at=case when p_status='sent' then verified_at else null end where id=r.id;
 return jsonb_build_object('ok',true);
end;$$;
create or replace function snote_purchase_private.snote_purchase_verify(p_token_hash text,p_challenge_id uuid,p_otp_hash text,p_session_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;at timestamptz:=clock_timestamp();expiry timestamptz;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r);if e is not null then return e;end if;
 if p_challenge_id is null or p_otp_hash is null or p_otp_hash!~'^[a-f0-9]{64}$' or p_session_hash is null or p_session_hash!~'^[a-f0-9]{64}$' then return snote_purchase_private.failure('VALIDATION_ERROR','인증 입력을 확인해 주세요.');end if;
 if r.challenge_id is distinct from p_challenge_id then return snote_purchase_private.failure('INVALID_CODE','현재 인증번호를 다시 확인해 주세요.');end if;
 if r.otp_attempts>=5 then return snote_purchase_private.failure('LOCKED','인증번호 확인 횟수를 초과했습니다. 새 인증번호를 요청해 주세요.');end if;
 if r.otp_delivery_status<>'sent' or r.otp_hash is null then return snote_purchase_private.failure('INVALID_CODE','현재 인증번호를 다시 확인해 주세요.');end if;
 at:=clock_timestamp();if r.otp_expires_at is null or r.otp_expires_at<=at then
  update snote_purchase_private.requests set otp_hash=null,otp_expires_at=null where id=r.id;
  return snote_purchase_private.failure('INVALID_CODE','인증번호 사용 기한이 지났습니다.');
 end if;
 if r.otp_hash<>p_otp_hash then
  update snote_purchase_private.requests set otp_attempts=otp_attempts+1,otp_hash=case when otp_attempts+1>=5 then null else otp_hash end where id=r.id;
  return snote_purchase_private.failure(case when r.otp_attempts+1>=5 then 'LOCKED' else 'INVALID_CODE' end,'인증번호가 일치하지 않습니다.');
 end if;
 expiry:=least(at+interval '30 minutes',r.expires_at);
 update snote_purchase_private.requests set otp_hash=null,otp_expires_at=null,session_hash=p_session_hash,session_expires_at=expiry,verified_at=at where id=r.id;
 return jsonb_build_object('ok',true,'id',r.id,'snapshot',r.snapshot,'companyName',r.company_name,'ownerName',r.owner_name,'expiresAt',r.expires_at,'sessionExpiresAt',expiry);
end;$$;
create or replace function snote_purchase_private.snote_purchase_context(p_token_hash text,p_session_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;e jsonb;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r);if e is not null then return e;end if;
 if p_session_hash is null or p_session_hash!~'^[a-f0-9]{64}$' or r.session_hash is null or r.session_hash<>p_session_hash or r.session_expires_at is null or r.session_expires_at<=clock_timestamp() or r.verified_at is null then
  return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 return jsonb_build_object('ok',true,'id',r.id,'snapshot',r.snapshot,'companyName',r.company_name,'ownerName',r.owner_name,'expiresAt',r.expires_at,'sessionExpiresAt',r.session_expires_at);
end;$$;
create or replace function snote_purchase_private.snote_purchase_submit(p_token_hash text,p_session_hash text,p_submission_id uuid,p_signature jsonb,p_consent_version text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r snote_purchase_private.requests;c snote_purchase_private.records;e jsonb;signature jsonb;at timestamptz;
begin
 perform snote_purchase_private.service();r:=snote_purchase_private.lock_request(p_token_hash);e:=snote_purchase_private.request_error(r,false);if e is not null then return e;end if;
 if p_submission_id is null or p_consent_version is distinct from 'purchase-v1' then return snote_purchase_private.failure('VALIDATION_ERROR','매입 확인 동의를 확인해 주세요.');end if;
 signature:=snote_intake_private.wizard_signature(p_signature);
 if signature is null then return snote_purchase_private.failure('VALIDATION_ERROR','확인 내용을 읽고 서명해 주세요.');end if;
 if p_session_hash is null or p_session_hash!~'^[a-f0-9]{64}$' then return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 if r.submitted_at is not null then
  select * into c from snote_purchase_private.records where source_request_id=r.id;
  if found and c.submission_id=p_submission_id and c.signature=signature and c.session_hash=p_session_hash then
   return jsonb_build_object('ok',true,'id',r.id,'recordId',c.id,'submittedAt',c.submitted_at,'alreadySubmitted',true);
  end if;
  return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 확인을 마친 자료입니다. 기존 서명은 변경하지 않았습니다.');
 end if;
 if r.session_hash is null or r.session_hash<>p_session_hash or r.session_expires_at is null or r.session_expires_at<=clock_timestamp() or r.verified_at is null then
  return snote_purchase_private.failure('SESSION_EXPIRED','휴대전화 확인을 다시 진행해 주세요.');end if;
 if exists(select 1 from snote_purchase_private.records where company_id=r.company_id and owner_id=r.owner_id and submission_id=p_submission_id) then return snote_purchase_private.failure('ALREADY_SUBMITTED','이미 사용한 제출 요청입니다. 기존 자료는 변경하지 않았습니다.');end if;
 at:=clock_timestamp();
 insert into snote_purchase_private.records(source_request_id,company_id,owner_id,snapshot,snapshot_hash,company_name,owner_name,submission_id,session_hash,consent_version,signature,verified_at,submitted_at)
 values(r.id,r.company_id,r.owner_id,r.snapshot,r.snapshot_hash,r.company_name,r.owner_name,p_submission_id,p_session_hash,'purchase-v1',signature,r.verified_at,at) returning * into c;
 update snote_purchase_private.requests set submitted_at=at,otp_hash=null,otp_expires_at=null where id=r.id;
 -- A failure rolls back both the signed record and completion. No sale customer
 -- record, vehicle status, contract or accounting row is read or written here.
 return jsonb_build_object('ok',true,'id',r.id,'recordId',c.id,'submittedAt',at,'alreadySubmitted',false);
end;$$;

-- Public PostgREST entrypoints keep caller privileges. Only the matching
-- guarded private endpoint elevates; helpers and raw tables remain unavailable.
create or replace function public.snote_purchase_create(p_request_id uuid,p_token_hash text,p_snapshot jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_create(p_request_id,p_token_hash,p_snapshot);
$$;
create or replace function public.snote_purchase_list(p_status text default 'completed',p_cursor uuid default null,p_limit integer default 20)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_list(p_status,p_cursor,p_limit);
$$;
create or replace function public.snote_purchase_read(p_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_read(p_id);
$$;
create or replace function public.snote_purchase_revoke(p_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_revoke(p_id);
$$;
create or replace function public.snote_purchase_info(p_token_hash text)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_info(p_token_hash);
$$;
create or replace function public.snote_purchase_challenge(p_token_hash text,p_phone text,p_challenge_id uuid,p_otp_hash text)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_challenge(p_token_hash,p_phone,p_challenge_id,p_otp_hash);
$$;
create or replace function public.snote_purchase_delivery(p_id uuid,p_kind text,p_challenge_id uuid,p_status text)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_delivery(p_id,p_kind,p_challenge_id,p_status);
$$;
create or replace function public.snote_purchase_verify(p_token_hash text,p_challenge_id uuid,p_otp_hash text,p_session_hash text)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_verify(p_token_hash,p_challenge_id,p_otp_hash,p_session_hash);
$$;
create or replace function public.snote_purchase_context(p_token_hash text,p_session_hash text)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_context(p_token_hash,p_session_hash);
$$;
create or replace function public.snote_purchase_submit(p_token_hash text,p_session_hash text,p_submission_id uuid,p_signature jsonb,p_consent_version text)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_purchase_private.snote_purchase_submit(p_token_hash,p_session_hash,p_submission_id,p_signature,p_consent_version);
$$;

revoke all on all functions in schema snote_purchase_private from public,anon,authenticated,service_role;
revoke all on function public.snote_purchase_create(uuid,text,jsonb),public.snote_purchase_list(text,uuid,integer),public.snote_purchase_read(uuid),public.snote_purchase_revoke(uuid),
 public.snote_purchase_info(text),public.snote_purchase_challenge(text,text,uuid,text),public.snote_purchase_delivery(uuid,text,uuid,text),public.snote_purchase_verify(text,uuid,text,text),public.snote_purchase_context(text,text),public.snote_purchase_submit(text,text,uuid,jsonb,text)
 from public,anon,authenticated,service_role;
grant execute on function public.snote_purchase_create(uuid,text,jsonb),public.snote_purchase_list(text,uuid,integer),public.snote_purchase_read(uuid),public.snote_purchase_revoke(uuid) to authenticated;
grant execute on function public.snote_purchase_info(text),public.snote_purchase_challenge(text,text,uuid,text),public.snote_purchase_delivery(uuid,text,uuid,text),public.snote_purchase_verify(text,uuid,text,text),public.snote_purchase_context(text,text),public.snote_purchase_submit(text,text,uuid,jsonb,text) to service_role;
-- This schema is not exposed by PostgREST. USAGE is necessary for the
-- invoker wrappers, but only guarded endpoints are executable by their role.
grant usage on schema snote_purchase_private to authenticated,service_role;
grant execute on function snote_purchase_private.snote_purchase_create(uuid,text,jsonb),snote_purchase_private.snote_purchase_list(text,uuid,integer),snote_purchase_private.snote_purchase_read(uuid),snote_purchase_private.snote_purchase_revoke(uuid) to authenticated;
grant execute on function snote_purchase_private.snote_purchase_info(text),snote_purchase_private.snote_purchase_challenge(text,text,uuid,text),snote_purchase_private.snote_purchase_delivery(uuid,text,uuid,text),snote_purchase_private.snote_purchase_verify(text,uuid,text,text),snote_purchase_private.snote_purchase_context(text,text),snote_purchase_private.snote_purchase_submit(text,text,uuid,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
