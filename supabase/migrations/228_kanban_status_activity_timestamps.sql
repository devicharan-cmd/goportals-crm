-- Kanban cards show when a task entered its current status by reading the
-- existing task_activity history. No duplicate timestamp is stored on tasks.
begin;

-- Supports the current-status activity lookup used in each paged card result.
create index if not exists task_activity_current_status_at_idx
  on public.task_activity (task_id, new_value, created_at desc)
  where action = 'status_changed';

-- The high-performance task list and Kanban RPCs build an explicit task JSON
-- projection. Add a derived current-status timestamp from the existing activity
-- timeline, falling back to the task creation time for tasks never moved.
do $rpc$
declare
  v_name text;
  v_definition text;
  v_updated text;
begin
  foreach v_name in array array[
    'staff_task_board_initial_pages',
    'staff_task_list_page'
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
      raise exception 'Could not add the activity timestamp to public.%', v_name;
    end if;

    execute v_updated;
  end loop;
end
$rpc$;

notify pgrst, 'reload schema';

commit;
