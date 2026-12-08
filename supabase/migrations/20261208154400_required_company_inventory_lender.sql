begin;

-- Add a built-in choice to the read projection only. Existing company limits,
-- rates, dataset revisions and ancillary settings are never rewritten here.
create or replace function snote_dealer_rate_private.company_fallback(p_company uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare payload jsonb;item jsonb;name text;limit_text text;rate_text text;names text[]:='{}';rates jsonb:='{}';limit_value numeric;rate numeric;
begin
 select d.payload into payload from public.zc_datasets d where d.company_id=p_company and d.dataset='finance_limits' and d.owner_id='00000000-0000-0000-0000-000000000000'::uuid;
 if not found then return jsonb_build_object('lenderNames',jsonb_build_array('KB캐피탈','JB우리금융','메리츠','현대캐피탈','상사재고'),'rates','{}'::jsonb);end if;
 if jsonb_typeof(payload) is distinct from 'array' then return jsonb_build_object('lenderNames','[]'::jsonb,'rates',rates);end if;
 for item in select value from jsonb_array_elements(payload) loop
  if jsonb_typeof(item) is distinct from 'array' or jsonb_typeof(item->0) is distinct from 'string' then continue;end if;
  name:=item->>0;limit_text:=item->>1;
  if char_length(name) not between 1 and 45 or name<>btrim(name) or name~'[[:cntrl:]]' or name=any(names) or array_length(names,1)>=100 then continue;end if;
  -- Keep the existing legacy amount validation and never return any limit.
  if jsonb_typeof(item->1) not in('number','string') or limit_text is null or char_length(limit_text)>50 or limit_text!~'^[+]?[0-9]+([.][0-9]+)?([eE][+-]?[0-9]+)?$' then continue;end if;
  begin limit_value:=limit_text::numeric;exception when numeric_value_out_of_range or invalid_text_representation then continue;end;
  if limit_value<0 or limit_value>100000000 then continue;end if;
  names:=array_append(names,name);rate_text:=item->>2;
  if jsonb_typeof(item->2) not in('number','string') or rate_text is null or char_length(rate_text)>50 or rate_text!~'^[+]?[0-9]+([.][0-9]+)?([eE][+-]?[0-9]+)?$' then continue;end if;
  begin rate:=rate_text::numeric;exception when numeric_value_out_of_range or invalid_text_representation then continue;end;
  if rate>=0 and rate<=100 then rates:=rates||jsonb_build_object(name,round(rate,4));end if;
 end loop;
 -- Legacy clients validate at most 100 server names. Never evict a configured
 -- name at that boundary: current clients add the single fixed choice locally.
 if not('상사재고'=any(names)) and coalesce(array_length(names,1),0)<100 then names:=array_append(names,'상사재고');end if;
 return jsonb_build_object('lenderNames',to_jsonb(names),'rates',rates);
end$$;

commit;
