-- Append-only scan history and accounting attachments. No public Storage URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('snote-scanner-review','snote-scanner-review',false,16777216,array['application/pdf','image/jpeg','image/png','image/webp']);
create policy snote_review_service_only on storage.objects as restrictive for all to anon,authenticated
using (bucket_id <> 'snote-scanner-review') with check (bucket_id <> 'snote-scanner-review');

create table snote_scanner_private.review_sources (
 company_id uuid not null, id uuid not null, actor_id uuid not null, created_at timestamptz not null default now(),
 sha text not null check(sha ~ '^[0-9a-f]{64}$'), pages int not null check(pages between 1 and 250),
 requests uuid[], ordered boolean not null default false, revision int, primary key(company_id,id), check(revision is null or (revision>0 and pages=1))
);
create index review_source_time on snote_scanner_private.review_sources(company_id,created_at desc,id desc);
create index review_source_sha on snote_scanner_private.review_sources(company_id,sha);
create table snote_scanner_private.review_pages (
 company_id uuid not null, source_id uuid not null, n int not null check(n between 1 and 250),
 sha text not null check(sha ~ '^[0-9a-f]{64}$'), object_id uuid not null, mime text not null check(mime in ('image/jpeg','image/png','image/webp')),
 kind text not null check(kind in ('registration','performance','performanceBack','insurance','terms','receipt','other')),
 plate text not null check(length(plate)<=12), vin text not null check(vin='' or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'), uncertain boolean not null,
 primary key(company_id,source_id,n), foreign key(company_id,source_id) references snote_scanner_private.review_sources
);
create index review_page_sha on snote_scanner_private.review_pages(company_id,sha);
create table snote_scanner_private.review_links (
 company_id uuid not null, source_id uuid not null, n int not null, actor_id uuid not null, owner_id uuid not null,
 car_id text not null check(length(car_id) between 1 and 200), method text not null check(method in ('manual','match','order')),
 confirmed_at timestamptz not null default now(), primary key(company_id,source_id,n),
 foreign key(company_id,source_id,n) references snote_scanner_private.review_pages
);
create index review_car on snote_scanner_private.review_links(company_id,car_id,owner_id);
alter table snote_scanner_private.review_sources enable row level security;
alter table snote_scanner_private.review_pages enable row level security;
alter table snote_scanner_private.review_links enable row level security;
revoke all on snote_scanner_private.review_sources,snote_scanner_private.review_pages,snote_scanner_private.review_links from public,anon,authenticated,service_role;

-- A capture manifest precedes all uploads. Saved loose pages cannot be spliced
-- into a new feeder run or reordered after the fact.
create function snote_scanner_private.review_complete(s snote_scanner_private.review_sources)
returns boolean language sql stable set search_path='' as $$
 select s.requests is null or (
  select count(*) from snote_scanner_private.scans a join snote_scanner_private.requests r on r.id=a.request_id
   where a.company_id=s.company_id and r.actor_id=s.actor_id and a.request_id=any(s.requests)
    and a.stage='active' and a.deleted_at is null and a.revision=1
 )=s.pages;
$$;
revoke all on function snote_scanner_private.review_complete(snote_scanner_private.review_sources) from public,anon,authenticated,service_role;
create function snote_scanner_private.review_action(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 sid uuid := (p_payload->>'source')::uuid;
 num int := (p_payload->>'number')::int;
 src snote_scanner_private.review_sources;
 pg snote_scanner_private.review_pages;
 ids uuid[];
 scan snote_scanner_private.scans;
 item jsonb;
 cars jsonb;
 rows_json jsonb;
 result jsonb;
 fingerprint text;
begin
 if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'forbidden' using errcode='42501'; end if;
 perform snote_office_private.actor(p_actor,p_session,p_company);
 if not exists(select 1 from public.zc_members where company_id=p_company and user_id=p_actor and active and role='accountant')
 then raise exception 'forbidden' using errcode='42501'; end if;
 if p_action='authorize' then return '{}'::jsonb; end if;
 if p_action='batch' then
  select array_agg(x::uuid order by i) into ids from jsonb_array_elements_text(p_payload->'requests') with ordinality t(x,i);
  perform pg_advisory_xact_lock(hashtextextended(p_company::text,375));
  select * into src from snote_scanner_private.review_sources where company_id=p_company and id=sid;
  if found and src.actor_id=p_actor and src.requests=ids then return jsonb_build_object('source',sid); end if;
  if coalesce(cardinality(ids),0) not between 1 and 10 or cardinality(ids)<>(select count(distinct x) from unnest(ids)x)
   or exists(select 1 from snote_scanner_private.requests where id=any(ids))
   or exists(select 1 from snote_scanner_private.review_sources where company_id=p_company and requests && ids)
  then raise exception 'capture' using errcode='40001'; end if;
  insert into snote_scanner_private.review_sources(company_id,id,actor_id,sha,pages,requests,ordered)
   values(p_company,sid,p_actor,repeat(md5(ids::text),2),cardinality(ids),ids,(p_payload->>'ordered')::boolean);
  return jsonb_build_object('source',sid);
 end if;
 if p_action='history' then
  select coalesce(jsonb_agg(jsonb_build_object('source',s.id,'created',s.created_at,'pages',s.pages,'batch',s.requests is not null,'ordered',s.ordered,
   'scanIds',array(select a.id from snote_scanner_private.scans a where a.company_id=p_company and a.request_id=any(s.requests)),
   'ready',(select count(*) from snote_scanner_private.review_pages p where p.company_id=p_company and p.source_id=s.id),
   'assigned',(select count(*) from snote_scanner_private.review_links l where l.company_id=p_company and l.source_id=s.id))
   order by s.created_at desc,s.id desc),'[]') into result
  from (select * from snote_scanner_private.review_sources hist
   where company_id=p_company and revision is null and snote_scanner_private.review_complete(hist) order by created_at desc,id desc limit 50 offset (p_payload->>'offset')::int) s;
  return result;
 end if;
 if p_action='source' then
  if (p_payload->>'revision') is not null then
   perform 1 from snote_scanner_private.scans where company_id=p_company and id=sid and stage='active' and deleted_at is null
     and revision=(p_payload->>'revision')::int and sha256=p_payload->>'hash' for share;
  else
   perform 1 from storage.objects where bucket_id='snote-scanner-review' and name=p_company::text||'/'||sid::text||'/original.pdf';
  end if;
  if not found then raise exception 'source' using errcode='40001'; end if;
  insert into snote_scanner_private.review_sources(company_id,id,actor_id,sha,pages,revision)
  values(p_company,sid,p_actor,p_payload->>'hash',(p_payload->>'pages')::int,(p_payload->>'revision')::int)
  on conflict do nothing;
 end if;
 if p_action in ('source','original','page','store','image') then
  select * into src from snote_scanner_private.review_sources where company_id=p_company and id=sid for share;
  if not found or num is not null and num not between 1 and src.pages then raise exception 'source' using errcode='40001'; end if;
  if src.requests is not null then
   if p_action='original' then raise exception 'no pdf' using errcode='40001';end if;
   select a.* into scan from snote_scanner_private.scans a join snote_scanner_private.requests r on r.id=a.request_id
    where a.company_id=p_company and a.request_id=src.requests[num] and r.actor_id=src.actor_id
     and a.stage='active' and a.deleted_at is null and a.revision=1 for share of a;
   if not found and not (p_action='image' and exists(select 1 from snote_scanner_private.review_links where company_id=p_company and source_id=sid and n=num))
    then raise exception 'inactive' using errcode='40001';end if;
   if p_action='store' and scan.sha256 is distinct from p_payload->>'hash' then raise exception 'image' using errcode='40001';end if;
  end if;
  if src.revision is not null and not exists(select 1 from snote_scanner_private.scans where company_id=p_company and id=sid
    and stage='active' and deleted_at is null and revision=src.revision and sha256=src.sha)
    and not (p_action='image' and exists(select 1 from snote_scanner_private.review_links where company_id=p_company and source_id=sid and n=num))
    then raise exception 'inactive' using errcode='40001'; end if;
  if p_action='source' and src.sha is distinct from p_payload->>'hash' then raise exception 'conflict' using errcode='40001'; end if;
  if p_action='store' then
   perform 1 from storage.objects where bucket_id='snote-scanner-review'
    and name=p_company::text||'/'||sid::text||'/'||(p_payload->>'object')::uuid::text;
   if not found or src.revision is not null and src.sha is distinct from p_payload->>'hash' then raise exception 'image' using errcode='40001'; end if;
   insert into snote_scanner_private.review_pages(company_id,source_id,n,sha,object_id,mime,kind,plate,vin,uncertain)
    values(p_company,sid,num,p_payload->>'hash',(p_payload->>'object')::uuid,p_payload->>'mime',p_payload->>'kind',
     p_payload->>'plate',p_payload->>'vin',(p_payload->>'uncertain')::boolean);
  end if;
  select * into pg from snote_scanner_private.review_pages where company_id=p_company and source_id=sid and n=num;
  return jsonb_build_object('source',sid,'pages',src.pages,'hash',src.sha,'revision',src.revision,
   'scan',scan.id,'object',pg.object_id,'pageHash',pg.sha,'mime',pg.mime);
 end if;

 if p_action not in ('preview','confirm','attached') then raise exception 'invalid' using errcode='22023'; end if;
 if p_action='confirm' then
  perform snote_private.recycle_lock(p_company);
  perform 1 from public.zc_datasets where company_id=p_company and dataset='cars' order by owner_id for share;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('owner',d.owner_id,'id',c->>'id','plate',coalesce(c->>'plate',''),'vin',coalesce(c->>'vin',''),
  'model',left(c->>'model',60)) order by d.owner_id,c->>'id',c->>'plate',c->>'vin'),'[]') into cars
 from public.zc_datasets d cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload)='array' then d.payload else '[]'::jsonb end)c
 where d.company_id=p_company and d.dataset='cars' and d.owner_id<>'00000000-0000-0000-0000-000000000000'::uuid;
 if p_action='attached' then
  select coalesce(jsonb_agg(jsonb_build_object('source',l.source_id,'number',p.n,'kind',p.kind,'created',l.confirmed_at,'method',l.method)
   order by l.confirmed_at desc,l.source_id,p.n),'[]') into result
  from snote_scanner_private.review_links l join snote_scanner_private.review_pages p using(company_id,source_id,n)
  where l.company_id=p_company and l.car_id=p_payload->>'id' and exists(select 1 from jsonb_array_elements(cars) car
   where car->>'id'=l.car_id and car->>'owner'=l.owner_id::text)
   and (select count(*) from jsonb_array_elements(cars) car where car->>'id'=l.car_id)=1;
  return result;
 end if;
 select array_agg(x::uuid) into ids from jsonb_array_elements_text(p_payload->'sources') x;
 if coalesce(cardinality(ids),0) not between 1 and 250 then raise exception 'count' using errcode='22023'; end if;
 if p_action='confirm' then
  perform 1 from snote_scanner_private.review_sources where company_id=p_company and id=any(ids) order by id for update;
  perform 1 from snote_scanner_private.scans where company_id=p_company and (id=any(ids)
   or request_id in(select unnest(requests) from snote_scanner_private.review_sources where company_id=p_company and id=any(ids))) order by id for share;
 end if;
 if (select count(*) from snote_scanner_private.review_sources s where s.company_id=p_company and s.id=any(ids)
   and snote_scanner_private.review_complete(s) and (s.revision is null or exists(select 1 from snote_scanner_private.scans a where a.company_id=p_company and a.id=s.id
    and a.revision=s.revision and a.sha256=s.sha and a.stage='active' and a.deleted_at is null)))<>cardinality(ids)
 then raise exception 'source' using errcode='40001'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('source',s.id,'number',p.n,'ordered',s.revision is null and (s.requests is null or s.ordered),'kind',p.kind,'plate',p.plate,
  'vin',p.vin,'uncertain',p.uncertain,'hash',p.sha,'assigned',l.car_id,
  'duplicate',exists(select 1 from snote_scanner_private.review_pages q where q.company_id=p_company and q.sha=p.sha and (q.source_id,q.n)<>(s.id,p.n))
    or s.requests is null and exists(select 1 from snote_scanner_private.review_sources r where r.company_id=p_company and r.sha=s.sha and r.id<>s.id)
    or exists(select 1 from public.zc_media m where m.company_id=p_company and m.meta->>'scannerSourceSha256'=p.sha))
   order by array_position(ids,s.id),p.n),'[]') into rows_json
 from snote_scanner_private.review_sources s join snote_scanner_private.review_pages p on s.id=p.source_id and p.company_id=s.company_id
 left join snote_scanner_private.review_links l on l.company_id=s.company_id and l.source_id=s.id and l.n=p.n
 where s.company_id=p_company and s.id=any(ids);
 if jsonb_array_length(rows_json)<>(select sum(pages) from snote_scanner_private.review_sources where company_id=p_company and id=any(ids))
  or jsonb_array_length(rows_json)>250 then raise exception 'incomplete' using errcode='40001'; end if;
 fingerprint:=md5(cars::text||rows_json::text);
 if p_action='preview' then return jsonb_build_object('cars',cars,'pages',rows_json,'version',fingerprint); end if;
 if fingerprint is distinct from p_payload->>'version' or coalesce(jsonb_array_length(p_payload->'choices'),0) not between 1 and 250
 then raise exception 'stale' using errcode='40001'; end if;
 for item in select value from jsonb_array_elements(p_payload->'choices') loop
  if (select count(*) from jsonb_array_elements(cars) c where c->>'id'=item->'car'->>'id')<>1
    or not (cars @> jsonb_build_array(item->'car'))
    or not exists(select 1 from jsonb_array_elements(rows_json) r where r->>'source'=item->>'source' and r->>'number'=item->>'number'
      and r->>'hash'=item->>'hash' and r->>'assigned' is null)
  then raise exception 'target' using errcode='40001'; end if;
  insert into snote_scanner_private.review_links(company_id,source_id,n,actor_id,owner_id,car_id,method)
   values(p_company,(item->>'source')::uuid,(item->>'number')::int,p_actor,(item->'car'->>'owner')::uuid,item->'car'->>'id',item->>'method');
 end loop;
 return jsonb_build_object('count',jsonb_array_length(p_payload->'choices'));
end;
$$;
create function public.snote_scanner_review(p_actor uuid,p_session uuid,p_company uuid,p_action text,p_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select snote_scanner_private.review_action(p_actor,p_session,p_company,p_action,p_payload);
$$;
revoke all on function snote_scanner_private.review_action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_review(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function snote_scanner_private.review_action(uuid,uuid,uuid,text,jsonb),public.snote_scanner_review(uuid,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
