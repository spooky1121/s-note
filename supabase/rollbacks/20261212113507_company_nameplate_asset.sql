-- Disable new nameplate registration while retaining all objects, metadata,
-- constraints and administrator-only deletion protection. Reapply the forward
-- migration to enable nameplate uploads again. Existing three branding kinds
-- and all Storage policies/grants remain unchanged.
begin;
drop policy if exists snote_brand_media_insert_guard on public.zc_media;
create policy snote_brand_media_insert_guard on public.zc_media
  as restrictive for insert to authenticated
  with check (
    group_name <> 'companyNameplate'
    and (
      group_name not in ('companyStamp', 'companyLogo', 'companyOfficeStamp') or (
        owner_id = (select auth.uid())
        and exists (
          select 1 from public.zc_members as member
          where member.user_id = (select auth.uid())
            and member.company_id = zc_media.company_id
            and member.active is true and member.role = 'admin'
        )
      )
    )
  );
notify pgrst, 'reload schema';
commit;
