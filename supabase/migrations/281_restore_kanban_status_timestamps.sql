-- The optimized Kanban page RPCs replaced the original projection and stopped
-- returning the status-entry timestamp used by each task card. Restore it from
-- the existing activity history without storing duplicate timestamps.
begin;

do $rpc$
declare
  v_name text;
  v_definition text;
  v_updated text;
begin
  foreach v_name in array array[
    'staff_task_board_initial_pages',
    'staff_task_board_initial_pages_scoped',
    'staff_task_board_initial_pages_all'
  ] loop
    select pg_get_functiondef(proc.oid)
      into v_definition
      from pg_proc proc
      join pg_namespace namespace on namespace.oid = proc.pronamespace
     where namespace.nspname = 'public'
       and proc.proname = v_name
     order by proc.oid desc
     limit 1;

    if v_definition is null then
      raise exception 'public.% was not found', v_name;
    end if;

    v_updated := replace(
      v_definition,
      $snippet$'closed_at', task.closed_at,$snippet$,
      $replacement$'closed_at', task.closed_at,
          'status_entered_at', coalesce((
            select activity.created_at
            from public.task_activity activity
            where activity.task_id = task.id
              and activity.action = 'status_changed'
              and activity.new_value = task.status::text
            order by activity.created_at desc
            limit 1
          ), task.created_at),$replacement$
    );

    if v_updated = v_definition then
      raise exception 'Could not restore the status timestamp in public.%', v_name;
    end if;

    execute v_updated;
  end loop;
end
$rpc$;

notify pgrst, 'reload schema';

commit;
