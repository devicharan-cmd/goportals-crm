-- Evaluate reporting, history and privileged assignments once for a lead's
-- task list. Preserve the existing visibility helper for historical cases.
begin;
create function gochat_private.lead_visible_task_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  with recursive actor as materialized (
    select auth.uid() uid, public.auth_role() role
    where public.auth_role() in ('manager','team_lead')
  ), reports(id) as (
    select p.id from public.profiles p, actor a where p.reporting_to = a.uid
    union
    select p.id from public.profiles p join reports r on p.reporting_to = r.id
  ), history as materialized (
    select distinct h.task_id from public.task_activity h, actor a
    where h.action = 'assignee_changed' and (h.actor_id = a.uid or h.old_value = a.uid::text)
  ), coverage as materialized (
    select c.client_id, public.manager_covers_client(c.client_id) covered
    from (select distinct client_id from public.tasks) c, actor a where a.role = 'team_lead'
  )
  select t.id from public.tasks t cross join actor a
  left join public.profiles assigned on assigned.id = t.assigned_by
  left join public.profiles assignee on assignee.id = t.assignee_id
  left join history h on h.task_id = t.id
  left join coverage c on c.client_id = t.client_id
  where (t.task_group_id is null or public.task_workflow_visible(t.id))
    and case
      when t.assignee_id = a.uid or t.created_by = a.uid or t.assigned_by = a.uid then true
      when h.task_id is not null then public.can_see_task_row(t.id, t.ticket_id, t.client_id,
        t.department_id, t.assignee_id, t.created_by, t.assigned_by, t.is_urgent, t.status, t.visibility)
      when t.assignee_id in (select id from reports) then true
      when assigned.role = 'super_admin' or assignee.role = 'super_admin' then false
      when a.role = 'manager' then t.assignee_id is not null
      when a.role = 'team_lead' then t.assignee_id is not null and coalesce(c.covered, false)
      else false
    end;
$$;
revoke all on function gochat_private.lead_visible_task_ids() from public, anon;
grant execute on function gochat_private.lead_visible_task_ids() to authenticated;

drop policy tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (
  case
    when (select public.auth_role()) = 'employee' then id in (select gochat_private.employee_visible_task_ids())
    when (select public.auth_role()) in ('manager','team_lead') then id in (select gochat_private.lead_visible_task_ids())
    else
      ((select public.auth_role()) = 'super_admin' or task_group_id is null or public.task_workflow_visible(id))
      and ((select public.auth_role()) = 'super_admin' or (
        public.can_see_task_row(id, ticket_id, client_id, department_id, assignee_id,
          created_by, assigned_by, is_urgent, status, visibility)
        and ((select public.auth_role()) <> 'client' or (ticket_id is not null and visibility = 'public'))
      ))
  end
);
notify pgrst, 'reload schema';
commit;
