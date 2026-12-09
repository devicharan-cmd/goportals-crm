-- Task creators retain edit, reassignment, and deletion rights regardless of
-- staff role. Existing assignment-target, task-group, and schedule safeguards
-- remain in place.
begin;

create or replace function public.guard_assignee_task_edits() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role app_role := auth_role();
begin
  if v_uid is null
     or v_role is null
     or v_role = 'client'
     or current_setting('app.bypass_guard', true) = 'on' then
    return new;
  end if;

  -- A creator keeps control even if they were later removed as an assignee.
  if old.created_by = v_uid then
    return new;
  end if;

  if public.is_former_task_assignee(old.id) then
    raise exception 'Former assignees can view but cannot modify this task';
  end if;

  if v_role in ('super_admin', 'manager', 'team_lead')
     and old.assignee_id = v_uid then
    return new;
  end if;

  if not only_changed(to_jsonb(old), to_jsonb(new), array['status', 'updated_at']) then
    raise exception 'Only the current assignee or original task creator with an eligible role can edit this task';
  end if;

  return new;
end
$$;

-- The task write trigger contains employee-only field and reassignment guards.
-- Add the creator exception to those guards while retaining normal assignee
-- validation and the self-assigned-task ownership protection.
do $creator_write_permissions$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.guard_task_write()'::regprocedure)
    into v_definition;
  if v_definition is null then
    raise exception 'public.guard_task_write was not found';
  end if;

  v_updated := replace(
    v_definition,
    'and not public.is_task_self_assignment_controller(old.id) then',
    'and not public.is_task_self_assignment_controller(old.id)' || E'\n'
      || '         and old.created_by is distinct from v_uid then'
  );

  if v_updated = v_definition
     or (
       length(v_updated) - length(replace(
         v_updated,
         'and old.created_by is distinct from v_uid then',
         ''
       ))
     ) / length('and old.created_by is distinct from v_uid then') < 2 then
    raise exception 'Could not add task-creator edit, due-date, and reassignment permissions to guard_task_write';
  end if;

  execute v_updated;
end
$creator_write_permissions$;

-- Multi-assignee workflows keep their existing current/completed-sequence
-- protections, but a task creator of any staff role may edit future assignees.
do $creator_workflow_permissions$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.update_task_workflow_assignees(uuid,uuid[])'::regprocedure)
    into v_definition;
  if v_definition is null then
    raise exception 'public.update_task_workflow_assignees was not found';
  end if;

  v_updated := replace(
    v_definition,
    $existing$if v_role not in ('super_admin', 'manager', 'team_lead') then
    raise exception 'Only an eligible task editor can update assignees';
  end if;$existing$,
    $creator$if v_role not in ('super_admin', 'manager', 'team_lead')
     and not exists (
       select 1 from public.tasks task
       where task.id = p_task_id and task.created_by = v_uid
     ) then
    raise exception 'Only an eligible task editor or the task creator can update assignees';
  end if;$creator$
  );

  if v_updated = v_definition then
    raise exception 'Could not add task-creator permission to update_task_workflow_assignees';
  end if;

  execute v_updated;
end
$creator_workflow_permissions$;

-- Allow creators to pass both the safe file-removal preflight and the final
-- delete RPC. Keep schedule ownership and paused-schedule checks unchanged.
do $creator_delete_permissions$
declare
  v_definition text;
  v_updated text;
  v_signature regprocedure;
  v_function_name text;
begin
  foreach v_function_name in array array[
    'task_file_paths_for_deletion',
    'delete_task_for_assigner'
  ] loop
    if v_function_name = 'task_file_paths_for_deletion' then
      v_signature := 'public.task_file_paths_for_deletion(uuid,boolean)'::regprocedure;
    else
      v_signature := 'public.delete_task_for_assigner(uuid)'::regprocedure;
    end if;

    select pg_get_functiondef(v_signature::oid) into v_definition;
    if v_definition is null then
      raise exception 'public.% was not found', v_function_name;
    end if;

    v_updated := replace(
      v_definition,
      'if public.is_former_task_assignee(v_task.id) then',
      'if public.is_former_task_assignee(v_task.id)' || E'\n'
        || '     and v_task.created_by is distinct from auth.uid() then'
    );
    if v_updated = v_definition then
      raise exception 'Could not add creator exception to % former-assignee check', v_function_name;
    end if;
    v_definition := v_updated;

    v_updated := replace(
      v_definition,
      'if v_task.assigned_by is distinct from auth.uid()',
      'if v_task.assigned_by is distinct from auth.uid()' || E'\n'
        || '       and v_task.created_by is distinct from auth.uid()'
    );
    if v_updated = v_definition then
      raise exception 'Could not add creator exception to % assigner check', v_function_name;
    end if;

    execute v_updated;
  end loop;
end
$creator_delete_permissions$;

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (
    created_by = auth.uid()
    or (
      not public.is_former_task_assignee(id)
      and (
        public.is_task_self_assignment_controller(id)
        or assigned_by = auth.uid()
        or (assigned_by is null and assignee_id is null and created_by = auth.uid())
      )
    )
  );

notify pgrst, 'reload schema';

commit;
