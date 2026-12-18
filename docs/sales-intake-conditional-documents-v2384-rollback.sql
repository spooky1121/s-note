-- v2.384 rollback: deploy the previous API/customer assets before running this.
-- The migration is additive and can safely remain installed during app rollback.
-- This optional SQL removes only the modern write entry point. Keep the wider
-- slot/notice constraints and family read support so submitted signed selections
-- and encrypted documents remain intact and readable. Never delete family rows,
-- narrow constraints, or backfill signed jointOwnership values as rollback work.
begin;
revoke all on function public.snote_intake_submit_v6(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid,boolean) from public,anon,authenticated,service_role;
drop function public.snote_intake_submit_v6(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid,boolean);
notify pgrst, 'reload schema';
commit;

-- To restore modern submissions, reapply
-- supabase/migrations/20261218024221_sales_intake_conditional_documents.sql
-- before redeploying the v2.384 API/customer assets. Its repeated application
-- preserves rows, v5 submission behavior, ACLs and the read function's ACL.
