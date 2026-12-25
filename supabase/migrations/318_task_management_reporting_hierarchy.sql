-- Task management follows each copy's assignee reporting chain.
-- Status and deletion permissions remain separate.
begin;

create or replace function public.can_manage_task(p_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with recursive reports(id) as (
    select p.id from public.profiles p where p.reporting_to = auth.uid()
    union
    select child.id from public.profiles child join reports parent on child.reporting_to = parent.id
  )
  select coalesce((
    select auth.uid() is not null and auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
      and (
        t.created_by = auth.uid()
        or (auth_role() in ('super_admin', 'manager', 'team_lead') and (
          t.assignee_id = auth.uid() or t.assignee_id in (select id from reports)
        ))
      )
    from public.tasks t where t.id = p_task_id
  ), false)
$$;
revoke all on function public.can_manage_task(uuid) from public, anon;
grant execute on function public.can_manage_task(uuid) to authenticated;

create or replace function public.guard_assignee_task_edits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or auth_role() is null or auth_role() = 'client'
     or current_setting('app.bypass_guard', true) = 'on' then
    return new;
  end if;
  if public.can_manage_task(old.id) then return new; end if;
  if not only_changed(to_jsonb(old), to_jsonb(new), array['status', 'updated_at']) then
    raise exception 'Only the creator, eligible assignee, or their reporting managers can edit this task';
  end if;
  return new;
end
$$;

-- Keep the existing write and transition checks, while allowing reporting
-- managers through the team-lead scope check.
do $write_scope$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.guard_task_write()'::regprocedure) into v_definition;
  v_updated := replace(v_definition,
    'v_in_scope := coalesce(old.assignee_id = v_uid, false)',
    'v_in_scope := public.can_manage_task(old.id) or coalesce(old.assignee_id = v_uid, false)');
  if v_updated = v_definition then raise exception 'Could not update task write scope'; end if;
  v_definition := v_updated;
  v_updated := replace(v_definition, 'and old.assignee_id is distinct from v_uid then',
    'and old.assignee_id is distinct from v_uid and not public.can_manage_task(old.id) then');
  if v_updated = v_definition then raise exception 'Could not update self-assignment scope'; end if;
  execute v_updated;
end
$write_scope$;

create or replace function public.update_task_priority_urgency(
  p_task_id uuid,
  p_priority public.task_priority default null,
  p_is_urgent boolean default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found'; end if;
  if not public.can_manage_task(p_task_id) then
    raise exception 'You cannot change priority or urgency for this task';
  end if;
  if p_priority is null and p_is_urgent is null then
    raise exception 'Choose a priority or urgent value to update';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.tasks set priority = coalesce(p_priority, priority),
    is_urgent = coalesce(p_is_urgent, is_urgent) where id = p_task_id;
end
$$;
revoke all on function public.update_task_priority_urgency(uuid, public.task_priority, boolean) from public, anon;
grant execute on function public.update_task_priority_urgency(uuid, public.task_priority, boolean) to authenticated;

-- Reassign an active workflow copy without changing its sequence or history.
-- Ordinary tasks continue through the existing write guards.
create or replace function public.reassign_task(
  p_task_id uuid, p_assignee_id uuid, p_note text default null
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_task public.tasks%rowtype;
begin
  if p_note is not null and length(trim(p_note)) > 500 then
    raise exception 'Reassignment notes must be 500 characters or fewer';
  end if;
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found'; end if;
  if not public.can_manage_task(p_task_id) then
    raise exception 'You cannot reassign this task';
  end if;
  perform set_config('app.task_reassignment_note', coalesce(trim(p_note), ''), true);
  if v_task.task_group_id is not null then
    if not public.task_workflow_released(v_task.id) or v_task.status in ('completed', 'cancelled') then
      raise exception 'Only the active workflow copy can be reassigned';
    end if;
    if not exists (select 1 from public.profiles p where p.id = p_assignee_id
      and p.status = 'active' and p.role <> 'client')
      or not coalesce(public.can_assign_task(p_assignee_id), false) then
      raise exception 'Select an eligible staff assignee';
    end if;
    if exists (select 1 from public.tasks t where t.task_group_id = v_task.task_group_id
      and t.id <> v_task.id and t.assignee_id = p_assignee_id) then
      raise exception 'This person is already assigned to the workflow';
    end if;
    perform set_config('app.bypass_guard', 'on', true);
    update public.tasks set assignee_id = p_assignee_id, assigned_by = auth.uid(), assigned_at = now()
      where id = p_task_id;
    perform set_config('app.bypass_guard', 'off', true);
    -- The workflow notification trigger only sends assignment notices for
    -- sequence 1. An active later copy needs its own assignment notice.
    if v_task.assignee_sequence > 1 and v_task.assignee_id is distinct from p_assignee_id then
      insert into public.notifications (recipient_id, type, title, body, task_id, client_id)
      values (p_assignee_id, 'assigned', 'GP-' || v_task.task_number || ': Task assigned to you',
        v_task.title, v_task.id, v_task.client_id);
    end if;
  else
    update public.tasks set assignee_id = p_assignee_id where id = p_task_id;
  end if;
end
$$;
revoke all on function public.reassign_task(uuid, uuid, text) from public, anon;
grant execute on function public.reassign_task(uuid, uuid, text) to authenticated;

-- A workflow editor may manage only copies within their own scope. Removing
-- copies remains restricted to the original creator by the existing guard.
do $workflow_scope$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.update_task_workflow_assignees(uuid,uuid[])'::regprocedure)
    into v_definition;
  v_updated := replace(v_definition,
    'if v_uid is distinct from v_task.assignee_id and v_uid is distinct from v_task.created_by then',
    'if not public.can_manage_task(p_task_id) then');
  if v_updated = v_definition then raise exception 'Could not update workflow editor scope'; end if;
  v_definition := v_updated;
  v_updated := replace(v_definition, 'update public.tasks',
    'if exists (select 1 from public.tasks t where t.task_group_id = v_group'
    || ' and t.assignee_sequence = v_index and t.assignee_id is distinct from p_assignee_ids[v_index]'
    || ' and not public.can_manage_task(t.id)) then'
    || E'\n      raise exception ''You cannot reassign a workflow copy outside your reporting hierarchy'';\n    end if;\n    update public.tasks');
  if v_updated = v_definition then raise exception 'Could not update workflow copy scope'; end if;
  execute v_updated;
end
$workflow_scope$;

notify pgrst, 'reload schema';
commit;
