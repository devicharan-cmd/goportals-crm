-- Allow an authorized editor to add or remove future assignees on an existing
-- multi-assignee workflow. Single-assignee tasks are intentionally unaffected.
begin;

create or replace function public.update_task_workflow_assignees(
  p_task_id uuid,
  p_assignee_ids uuid[]
) returns table (task_id uuid, task_group_id uuid, assignee_sequence integer)
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role app_role := auth_role();
  v_task public.tasks%rowtype;
  v_template public.tasks%rowtype;
  v_group uuid;
  v_current_sequence integer;
  v_existing_count integer;
  v_index integer;
  v_new_id uuid;
begin
  if v_uid is null or v_role is null or v_role = 'client' then
    raise exception 'Only staff can edit task workflows';
  end if;
  if v_role not in ('super_admin', 'manager', 'team_lead') then
    raise exception 'Only an eligible task editor can update assignees';
  end if;
  if coalesce(array_length(p_assignee_ids, 1), 0) < 2 then
    raise exception 'A multi-assignee workflow requires at least two assignees';
  end if;
  if cardinality(p_assignee_ids) <> (select count(distinct id)::integer from unnest(p_assignee_ids) as ids(id)) then
    raise exception 'Each assignee may be selected only once';
  end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if v_task.id is null then raise exception 'Task not found'; end if;
  if v_task.task_group_id is null then raise exception 'Only multi-assignee workflows can be edited this way'; end if;
  if v_uid is distinct from v_task.assignee_id and v_uid is distinct from v_task.created_by then
    raise exception 'Only the current assignee or original task creator can edit this workflow';
  end if;

  v_group := v_task.task_group_id;
  select min(assignee_sequence), count(*)::integer
    into v_current_sequence, v_existing_count
  from public.tasks
  where task_group_id = v_group and status not in ('completed', 'cancelled');
  if v_current_sequence is null then raise exception 'Completed workflows cannot be edited'; end if;
  if array_length(p_assignee_ids, 1) < v_current_sequence then
    raise exception 'Completed workflow history cannot be removed';
  end if;

  -- Completed history and the active assignee stay fixed; only future copies
  -- may be changed, added, or removed.
  for v_index in 1..v_current_sequence loop
    if p_assignee_ids[v_index] is distinct from (
      select assignee_id from public.tasks
      where task_group_id = v_group and assignee_sequence = v_index
    ) then
      raise exception 'Completed workflow history and the current assignee cannot be changed';
    end if;
  end loop;
  for v_index in 1..array_length(p_assignee_ids, 1) loop
    if not public.can_assign_task(p_assignee_ids[v_index]) then
      raise exception 'You cannot assign tasks to this person';
    end if;
  end loop;

  select * into v_template from public.tasks
  where task_group_id = v_group and assignee_sequence = 1;
  perform set_config('app.bypass_guard', 'on', true);

  -- Keep existing rows (and their history) whenever their sequence remains.
  for v_index in v_current_sequence..least(v_existing_count, array_length(p_assignee_ids, 1)) loop
    update public.tasks
    set assignee_id = p_assignee_ids[v_index]
    where task_group_id = v_group and assignee_sequence = v_index;
  end loop;

  -- Add new future copies using the workflow's original task data.
  for v_index in greatest(v_existing_count + 1, v_current_sequence)..array_length(p_assignee_ids, 1) loop
    v_new_id := gen_random_uuid();
    insert into public.tasks (
      id, client_id, ticket_id, title, description, type, status, priority, is_urgent, source, visibility,
      department_id, platform_id, platform_ids, service_id, due_date, due_at, deadline_type, estimated_hours,
      actual_hours, created_by, assignee_id, assigned_by, assigned_at, parent_task_id, task_group_id, assignee_sequence
    ) values (
      v_new_id, v_template.client_id, v_template.ticket_id, v_template.title, v_template.description,
      v_template.type, 'todo', v_template.priority, v_template.is_urgent, v_template.source, v_template.visibility,
      v_template.department_id, v_template.platform_id, v_template.platform_ids, v_template.service_id,
      v_template.due_date, v_template.due_at, v_template.deadline_type, v_template.estimated_hours, null,
      v_template.created_by, p_assignee_ids[v_index], v_template.assigned_by, now(), v_template.parent_task_id,
      v_group, v_index
    );
  end loop;

  -- Copies removed from the tail are always future copies because the current
  -- sequence and all completed history were validated above.
  delete from public.tasks
  where task_group_id = v_group and assignee_sequence > array_length(p_assignee_ids, 1);

  perform set_config('app.bypass_guard', 'off', true);
  return query
    select t.id, t.task_group_id, t.assignee_sequence
    from public.tasks t
    where t.task_group_id = v_group
    order by t.assignee_sequence;
exception when others then
  perform set_config('app.bypass_guard', 'off', true);
  raise;
end
$$;

revoke all on function public.update_task_workflow_assignees(uuid, uuid[]) from public, anon;
grant execute on function public.update_task_workflow_assignees(uuid, uuid[]) to authenticated;
commit;
