begin;
create function public.rel04_admin_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s private.rel04_state%rowtype; b private.rel04_batch%rowtype;
begin
 if auth.uid() is null or not (select private.is_admin()) then raise exception 'REL04_ADMIN_REQUIRED'; end if;
 select * into s from private.rel04_state where id;
 if not found then raise exception 'REL04_NOT_AVAILABLE'; end if;
 select * into b from private.rel04_batch where ticket=s.active;
 return jsonb_build_object('armed',s.armed,'ever_armed',s.ever_armed,'halted',s.halted is not null,'batch_limit',s.batch_limit,
 'eligible',(select count(*) from private.rel04_eligible()),'previous_jobs',(select count(*) from public.event_publication_jobs),
 'running',(select count(*) from public.event_publication_jobs where status='RUNNING'),
 'excluded_jobs',(select count(*) from private.rel04_excluded),'excluded_events',(select count(*) from private.rel04_excluded_events),
 'completed',(select count(*) from private.rel04_batch where phase='complete'),'canary_clear',not exists(select 1 from public.publication_canary_status() c where c.armed or c.halted),
 'active_phase',b.phase,'preview_run',b.preview_run,'execute_run',b.execute_run);
end $$;
revoke all on function public.rel04_admin_status() from public,anon,authenticated,service_role;
grant execute on function public.rel04_admin_status() to authenticated;
commit;
