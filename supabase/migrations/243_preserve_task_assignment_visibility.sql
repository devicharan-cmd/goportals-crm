-- Keep all staff participants able to view a task across reassignment.
-- Status and reassignment permissions remain separate controls.
begin;

-- Assignment-participant visibility checks look up prior assignee values for a
-- specific task. The existing task_id/created_at history index does not cover
-- that predicate, so keep a narrow partial index for reassignment history.
create index if not exists task_activity_assignee_changed_old_value_idx
  on public.task_activity (task_id, old_value)
  where action = 'assignee_changed';

create or replace function public.task_assignment_participant(p_task_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
    and exists (
      select 1
      from public.tasks task
      where task.id = p_task_id
        and (
          task.assignee_id = auth.uid()
          or task.created_by = auth.uid()
          or task.assigned_by = auth.uid()
          or exists (
            select 1
            from public.task_activity activity
            where activity.task_id = task.id
              and activity.action = 'assignee_changed'
              and activity.actor_id = auth.uid()
          )
          or exists (
            select 1
            from public.task_activity activity
            where activity.task_id = task.id
              and activity.action = 'assignee_changed'
              and activity.old_value = auth.uid()::text
          )
        )
    )
$$;

revoke all on function public.task_assignment_participant(uuid) from public, anon;
grant execute on function public.task_assignment_participant(uuid) to authenticated;

create or replace function public.can_see_task(p_task_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.task_workflow_visible(p_task_id) and coalesce((
    select case
      when auth_role() = 'client' then
        t.visibility = 'public'
        and t.client_id = my_client_id()
        and (t.ticket_id is null or public.can_see_ticket(t.ticket_id))
      when public.task_assignment_participant(t.id) then true
      when auth_role() in ('manager', 'team_lead')
       and t.assignee_id is not null
       and exists (
         with recursive reports(id) as (
           select p.id from public.profiles p where p.reporting_to = auth.uid()
           union
           select child.id
           from public.profiles child
           join reports parent on child.reporting_to = parent.id
         )
         select 1 from reports where id = t.assignee_id
       ) then true
      else public.task_visible(
        t.client_id, t.department_id, t.assignee_id, t.created_by,
        t.is_urgent, t.status, t.assigned_by
      )
    end
    from public.tasks t
    where t.id = p_task_id
  ), false)
$$;

create or replace function public.can_see_task_row(
  p_task_id uuid,
  p_ticket_id uuid,
  p_client_id uuid,
  p_department_id uuid,
  p_assignee_id uuid,
  p_created_by uuid,
  p_assigned_by uuid,
  p_is_urgent boolean,
  p_status public.task_status,
  p_visibility text
) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case
    when auth_role() = 'client' then
      p_visibility = 'public'
      and p_client_id = my_client_id()
      and (p_ticket_id is null or public.can_see_ticket(p_ticket_id))
    when public.task_assignment_participant(p_task_id) then true
    when auth_role() in ('manager', 'team_lead')
     and p_assignee_id is not null
     and exists (
       with recursive reports(id) as (
         select profile.id
         from public.profiles profile
         where profile.reporting_to = auth.uid()
         union
         select child.id
         from public.profiles child
         join reports parent on child.reporting_to = parent.id
       )
       select 1 from reports where id = p_assignee_id
     ) then true
    else public.task_visible(
      p_client_id, p_department_id, p_assignee_id, p_created_by,
      p_is_urgent, p_status, p_assigned_by
    )
  end, false)
$$;

revoke all on function public.can_see_task(uuid) from public, anon;
grant execute on function public.can_see_task(uuid) to authenticated;
revoke all on function public.can_see_task_row(uuid, uuid, uuid, uuid, uuid, uuid, uuid, boolean, public.task_status, text)
  from public, anon;
grant execute on function public.can_see_task_row(uuid, uuid, uuid, uuid, uuid, uuid, uuid, boolean, public.task_status, text)
  to authenticated;

notify pgrst, 'reload schema';

commit;
