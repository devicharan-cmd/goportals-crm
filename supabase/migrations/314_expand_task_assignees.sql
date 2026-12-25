-- Convert an ordinary task into an ordered staff workflow while preserving its ID.
begin;

create or replace function public.expand_task_assignees(p_task_id uuid, p_assignee_ids uuid[])
returns table (task_id uuid, task_group_id uuid, assignee_sequence integer)
language plpgsql security definer set search_path = public as $$
declare
  v_task public.tasks%rowtype;
  v_group uuid;
  v_index integer;
begin
  if auth.uid() is null or auth_role() is null or auth_role() = 'client' then
    raise exception 'Only staff can edit task assignments';
  end if;
  select * into v_task from public.tasks where id = p_task_id for update;
  if v_task.id is null then raise exception 'Task not found'; end if;
  if auth.uid() is distinct from v_task.created_by
     and not coalesce(auth_role() in ('super_admin', 'manager', 'team_lead') and auth.uid() = v_task.assignee_id, false) then
    raise exception 'You cannot edit this task';
  end if;
  if v_task.task_group_id is not null or v_task.is_scheduled or v_task.status in ('completed', 'cancelled') then
    raise exception 'This task cannot be converted to a workflow';
  end if;
  if coalesce(cardinality(p_assignee_ids), 0) < 2
     or cardinality(p_assignee_ids) <> (select count(distinct id)::integer from unnest(p_assignee_ids) as ids(id)) then
    raise exception 'Select at least two different assignees';
  end if;
  if exists (
    select 1 from unnest(p_assignee_ids) as ids(id)
    left join public.profiles p on p.id = ids.id
    where p.id is null or p.role = 'client' or not coalesce(public.can_assign_task(ids.id), false)
  ) then
    raise exception 'You cannot assign tasks to one or more selected people';
  end if;

  v_group := gen_random_uuid();
  perform set_config('app.bypass_guard', 'on', true);
  update public.tasks set task_group_id = v_group, assignee_sequence = 1,
    assignee_id = p_assignee_ids[1] where id = p_task_id;
  for v_index in 2..cardinality(p_assignee_ids) loop
    insert into public.tasks (
      id, client_id, ticket_id, title, description, type, status, priority, is_urgent, source, visibility,
      department_id, platform_id, platform_ids, service_id, due_date, due_at, deadline_type, estimated_hours,
      actual_hours, created_by, assignee_id, assigned_by, assigned_at, parent_task_id, task_group_id, assignee_sequence
    ) values (
      gen_random_uuid(), v_task.client_id, v_task.ticket_id, v_task.title, v_task.description, v_task.type,
      'todo', v_task.priority, v_task.is_urgent, v_task.source, v_task.visibility, v_task.department_id,
      v_task.platform_id, v_task.platform_ids, v_task.service_id, v_task.due_date, v_task.due_at,
      v_task.deadline_type, v_task.estimated_hours, null, v_task.created_by, p_assignee_ids[v_index],
      v_task.assigned_by, now(), v_task.parent_task_id, v_group, v_index
    );
  end loop;
  perform set_config('app.bypass_guard', 'off', true);
  return query select t.id, t.task_group_id, t.assignee_sequence
    from public.tasks t where t.task_group_id = v_group order by t.assignee_sequence;
end;
$$;

revoke all on function public.expand_task_assignees(uuid, uuid[]) from public, anon;
grant execute on function public.expand_task_assignees(uuid, uuid[]) to authenticated;
notify pgrst, 'reload schema';
commit;
