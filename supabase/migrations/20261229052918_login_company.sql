-- Read the signed-in user's company and active staff in one snapshot.
-- Keep the same column grants and RLS checks as the three direct reads.
begin;

create function public.snote_login_company()
returns jsonb language plpgsql stable security invoker set search_path='' as $fn$
declare
  actor uuid := auth.uid();
  company_id_for_actor uuid;
  is_active boolean;
  company jsonb;
  members jsonb;
begin
  begin
    select m.company_id, m.active into strict company_id_for_actor, is_active
      from public.zc_members m where m.user_id=actor;
  exception when no_data_found then
    return null;
  end;
  if is_active is not true then
    return jsonb_build_object('userId',actor,'active',false);
  end if;

  -- A missing or inaccessible company must fail the login, not start signup.
  select jsonb_build_object('id',c.id,'name',c.name,'rrn_enabled',c.rrn_enabled)
    into strict company from public.zc_companies c where c.id=company_id_for_actor;
  select jsonb_agg(jsonb_build_object(
      'user_id',m.user_id,'company_id',m.company_id,'role',m.role,
      'display_name',m.display_name,'active',m.active,'phone',m.phone))
    into members from public.zc_members m
    where m.company_id=company_id_for_actor and m.active;

  return jsonb_build_object('userId',actor,'active',true,'company',company,
    'members',coalesce(members,'[]'::jsonb));
end;
$fn$;

revoke all on function public.snote_login_company() from public,anon,authenticated,service_role;
grant execute on function public.snote_login_company() to authenticated;
notify pgrst, 'reload schema';
commit;
