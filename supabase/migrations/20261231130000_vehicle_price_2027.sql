-- Reference data only. No triggers on, reads from or changes to vehicle/settlement data.
begin;
create schema if not exists snote_valuation_private;
revoke all on schema snote_valuation_private from public,anon,authenticated,service_role;
create table snote_valuation_private.sources (
  yr integer primary key, source jsonb not null, valuation_rules jsonb not null,
  check(yr = (source->>'year')::integer)
);
create table snote_valuation_private.prices (
  yr integer not null references snote_valuation_private.sources,
  sheet text not null, line integer not null, item jsonb not null,
  primary key (yr,sheet,line),
  check (item->>'kind' in ('model','format','modification') and line>0)
);
create index prices_format on snote_valuation_private.prices (yr,(item->>'formatKey')) where item->>'formatKey'<>'';
create index prices_name on snote_valuation_private.prices (yr, (item->>'nameKey') text_pattern_ops) where item->>'nameKey'<>'';
create index prices_model on snote_valuation_private.prices (yr, (item->>'modelKey') text_pattern_ops) where item->>'modelKey'<>'';
-- Shared by rows with the same base and statutory classification. Index 1 is
-- age 0. A missing rate never becomes a zero valuation.
create table snote_valuation_private.standards (
  yr integer not null references snote_valuation_private.sources,
  category text not null, origin text not null, price_won bigint not null,
  private_won bigint[] not null, business_won bigint[] not null,
  primary key(yr,category,origin,price_won),
  check(price_won>0 and cardinality(private_won)=21 and cardinality(business_won)=21)
);
alter table snote_valuation_private.prices enable row level security;
alter table snote_valuation_private.standards enable row level security;
alter table snote_valuation_private.sources enable row level security;
revoke all on all tables in schema snote_valuation_private from public,anon,authenticated,service_role;

create function snote_valuation_private.lookup(q jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  fmt text:=coalesce(q->>'formatKey','');
  nm text:=coalesce(q->>'nameKey','');
  mdl text:=coalesce(q->>'modelKey','');
  result jsonb;
begin
  if not snote_session_private.is_current() is true then raise insufficient_privilege; end if;
  perform 1 from snote_taxonomy_private.member(true);
  if jsonb_typeof(q) is distinct from 'object' or octet_length(q::text)>4096
    or q->>'year' is distinct from '2027'
    or (fmt='' and greatest(length(nm),length(mdl))<2) then
    raise exception 'Invalid vehicle lookup' using errcode='22023';
  end if;
  -- Explicit prefix escaping prevents wildcard input becoming a catalogue scan.
  with matches as materialized (
    select p.sheet,p.line,p.item from snote_valuation_private.prices p
    where p.yr=2027 and p.item->>'kind' in ('model','format')
      and (coalesce(q->>'category','')='' or p.item->>'category'=q->>'category')
      and (coalesce(q->>'origin','')='' or p.item->>'origin'=q->>'origin')
      and ((fmt<>'' and p.item->>'formatKey'<>'' and p.item->>'formatKey'=fmt)
        or (fmt='' and length(nm)>=2 and p.item->>'nameKey'<>''
            and p.item->>'nameKey' like replace(replace(replace(nm,'!','!!'),'%','!%'),'_','!_')||'%' escape '!')
        or (fmt='' and length(mdl)>=2 and p.item->>'modelKey'<>''
            and p.item->>'modelKey' like replace(replace(replace(mdl,'!','!!'),'%','!%'),'_','!_')||'%' escape '!'))
  ), page as (
    select * from matches order by
      (item->>'makeKey'=q->>'makeKey') desc,
      ((nm<>'' and item->>'nameKey'=nm) or (mdl<>'' and item->>'modelKey'=mdl)) desc,
      (item->>'fuelKey'=q->>'fuelKey') desc,sheet,line limit 50
  )
  select jsonb_build_object('source',s.source,'rules',s.valuation_rules,
    'total',(select count(*) from matches),'candidates',coalesce((
    select jsonb_agg(p.item||jsonb_build_object('standards',jsonb_build_object('private',v.private_won,'business',v.business_won)))
    from page p left join snote_valuation_private.standards v on
      v.yr=2027 and v.category=p.item->>'category' and v.origin=p.item->>'origin'
      and v.price_won=(p.item->>'priceWon')::bigint),'[]'::jsonb))
    into result from snote_valuation_private.sources s where s.yr=2027;
  if result is null then raise exception 'Missing reference dataset'; end if;
  return result;
end;
$fn$;
create function public.snote_vehicle_price_lookup(q jsonb)
returns jsonb language sql security invoker set search_path=''
as 'select snote_valuation_private.lookup(q)';
revoke all on function snote_valuation_private.lookup(jsonb), public.snote_vehicle_price_lookup(jsonb) from public,anon,authenticated,service_role;
grant usage on schema snote_valuation_private to authenticated;
grant execute on function snote_valuation_private.lookup(jsonb), public.snote_vehicle_price_lookup(jsonb) to authenticated;
commit;
