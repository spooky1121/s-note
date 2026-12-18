-- Roll back the company-listings UI before removing its read-only endpoint.
-- Existing vehicles, customer data, media, sharing and RLS are not modified.
begin;
revoke all on function public.snote_company_listings(uuid) from public,anon,authenticated,service_role;
drop function public.snote_company_listings(uuid);
revoke all on function snote_private.company_listings(uuid) from public,anon,authenticated,service_role;
drop function snote_private.company_listings(uuid);
-- Keep existing snote_private schema usage: other secured features depend on it.
notify pgrst,'reload schema';
commit;
