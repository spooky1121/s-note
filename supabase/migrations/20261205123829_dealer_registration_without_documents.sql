-- Ordinary dealer applications need no uploaded documents. Representative
-- applications and existing two-document dealer applications retain their rules.
begin;

alter table snote_private.registration_applications
 drop constraint if exists registration_applications_documents_check;
alter table snote_private.registration_applications
 add constraint registration_applications_documents_check check (
  jsonb_typeof(documents) = 'array'
  and (
   jsonb_array_length(documents) = 2
   or (coalesce(profile->>'kind', '') = 'dealer' and jsonb_array_length(documents) = 0)
  )
 );

create or replace function snote_private.registration_prepare(p_id uuid,p_profile jsonb,p_documents jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare profile jsonb;documents jsonb;app snote_private.registration_applications;
begin
 perform snote_private.registration_service();profile:=snote_private.registration_profile(p_profile);
 if p_id is null then raise exception 'VALIDATION_ERROR' using errcode='22023';end if;
 if profile->>'kind'='dealer' and p_documents='[]'::jsonb then documents:='[]'::jsonb;
 else documents:=snote_private.registration_documents(p_id,p_documents);end if;
 perform snote_private.registration_bucket();perform snote_private.registration_lock();perform snote_private.registration_expire();
 select * into app from snote_private.registration_applications where id=p_id for update;
 if found then
  if app.profile is distinct from profile or app.documents is distinct from documents then raise exception 'REGISTRATION_CONFLICT' using errcode='40001';end if;
  if app.stage in('expired','cancelled') then raise exception 'REGISTRATION_EXPIRED' using errcode='22023';end if;
  return jsonb_build_object('ok',true,'id',app.id,'stage',app.stage,'expiresAt',app.draft_expires_at);
 end if;
 perform snote_private.registration_company_assert(profile->>'companyName',profile->>'businessNumber');
 perform snote_private.registration_contact_assert(profile->>'email',profile->>'phone');
 insert into snote_private.registration_applications(id,profile,documents,company_key,business_number,email,phone)
  values(p_id,profile,documents,snote_private.registration_name(profile->>'companyName'),profile->>'businessNumber',profile->>'email',profile->>'phone') returning * into app;
 return jsonb_build_object('ok',true,'id',app.id,'stage',app.stage,'expiresAt',app.draft_expires_at);
end$f$;

commit;
