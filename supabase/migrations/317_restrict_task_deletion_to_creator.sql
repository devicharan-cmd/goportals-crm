-- Only the original task creator can delete a task. Scheduled tasks are
-- controlled by the schedule creator. Keep the existing file and schedule checks.
begin;

do $task_delete_creator$
declare
  v_function regprocedure;
  v_definition text;
  v_updated text;
  v_check text;
begin
  foreach v_function in array array[
    'public.task_file_paths_for_deletion(uuid,boolean)'::regprocedure,
    'public.delete_task_for_assigner(uuid)'::regprocedure
  ] loop
    select pg_get_functiondef(v_function::oid) into v_definition;
    v_check := case when v_function = 'public.task_file_paths_for_deletion(uuid,boolean)'::regprocedure
      then 'if not p_delete_schedule and v_task.created_by is distinct from auth.uid() then'
      else 'if v_task.created_by is distinct from auth.uid() then' end;
    v_updated := replace(v_definition,
      'if public.is_former_task_assignee(v_task.id)',
      v_check || E'\n    raise exception ''Only the original task creator can delete this task'';\n  end if;\n\n  if public.is_former_task_assignee(v_task.id)');
    if v_updated = v_definition then
      raise exception 'Could not update deletion guard for %', v_function;
    end if;
    execute v_updated;
  end loop;
end
$task_delete_creator$;

-- The scheduled deletion RPC already checks the schedule creator and pause state.
do $scheduled_delete_staff$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.delete_current_scheduled_task(uuid)'::regprocedure)
    into v_definition;
  v_updated := replace(v_definition, 'select schedule.* into v_schedule',
    'if auth.uid() is null or auth_role() is null or auth_role() = ''client'' then'
    || E'\n    raise exception ''Only active staff can delete tasks'';\n  end if;\n\n  select schedule.* into v_schedule');
  if v_updated = v_definition then
    raise exception 'Could not update scheduled task deletion guard';
  end if;
  execute v_updated;
end
$scheduled_delete_staff$;

-- Task deletion goes through the checked RPCs, which also handle files.
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (false);

-- Removing future workflow copies through the assignment editor also deletes
-- tasks, so reserve that operation for the original creator.
do $workflow_delete_creator$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.update_task_workflow_assignees(uuid,uuid[])'::regprocedure)
    into v_definition;
  v_updated := replace(v_definition, 'delete from public.tasks',
    'if v_uid is distinct from v_template.created_by and exists ('
    || 'select 1 from public.tasks where task_group_id = v_group and assignee_sequence > array_length(p_assignee_ids, 1)'
    || E') then\n    raise exception ''Only the original task creator can remove workflow tasks'';\n  end if;\n\n  delete from public.tasks');
  if v_updated = v_definition then
    raise exception 'Could not update workflow deletion guard';
  end if;
  execute v_updated;
end
$workflow_delete_creator$;

notify pgrst, 'reload schema';
commit;
