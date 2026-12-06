-- Scheduled tasks use the same staff-assignee rule as ordinary task creation.
-- Keep the separate client-assignee validation in create_task_schedule intact.
begin;

do $$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'public.create_task_schedule(uuid, jsonb, text, integer, date, time)'::regprocedure
  ) into v_definition;

  if position('not public.can_assign_task(v_assignee_id)' in v_definition) = 0 then
    if position('not public.can_assign(v_assignee_id)' in v_definition) = 0 then
      raise exception 'create_task_schedule staff assignment check was not found';
    end if;
    execute replace(
      v_definition,
      'not public.can_assign(v_assignee_id)',
      'not public.can_assign_task(v_assignee_id)'
    );
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
