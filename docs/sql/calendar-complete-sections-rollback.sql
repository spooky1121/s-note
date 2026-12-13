-- Prepared operator rollback. Removes only the new section reads. Existing
-- calendar/Google/source rows, prior RPCs and v2.356 null normalization remain.
begin;
drop function if exists public.snote_schedule_section_v1(uuid,text,text,integer,text);
drop function if exists snote_google_calendar_private.list_section_v1(uuid,text,text,integer,text);
drop function if exists snote_google_calendar_private.section_projection(uuid,text);
drop function if exists snote_google_calendar_private.section_hydrate(uuid,uuid,jsonb);
drop function if exists snote_google_calendar_private.section_ref(snote_schedule_private.events,date,date);
notify pgrst,'reload schema';
commit;
