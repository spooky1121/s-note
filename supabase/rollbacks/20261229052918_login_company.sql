begin;
drop function public.snote_login_company();
notify pgrst, 'reload schema';
commit;
