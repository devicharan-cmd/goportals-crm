-- Resolve an employee's visible task IDs once per statement. Restrict the
-- expensive history and hierarchy checks to tasks the employee could see.
begin;

create function public.employee_visible_task_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  with recursive actor as materialized (
    select auth.uid() as uid where public.auth_role() = 'employee'
  ), reports(id) as (
    select p.id from public.profiles p, actor a where p.reporting_to = a.uid
    union
    select p.id from public.profiles p join reports r on p.reporting_to = r.id
  ), candidates as materialized (
    select t.* from public.tasks t, actor a
    where t.assignee_id = a.uid or t.created_by = a.uid or t.assigned_by = a.uid
       or t.assignee_id in (select id from reports)
       or exists (
         select 1 from public.task_activity h where h.task_id = t.id
           and h.action = 'assignee_changed'
           and (h.actor_id = a.uid or h.old_value = a.uid::text)
       )
  )
  select t.id from candidates t, actor a
  where (t.task_group_id is null or public.task_workflow_visible(t.id))
    and (t.assignee_id = a.uid or t.created_by = a.uid or t.assigned_by = a.uid
      or public.can_see_task_row(t.id, t.ticket_id, t.client_id, t.department_id,
        t.assignee_id, t.created_by, t.assigned_by, t.is_urgent, t.status, t.visibility));
$$;
revoke all on function public.employee_visible_task_ids() from public, anon;
grant execute on function public.employee_visible_task_ids() to authenticated;

drop policy tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (
  case when (select public.auth_role()) = 'employee' then
    id in (select public.employee_visible_task_ids())
  else
    ((select public.auth_role()) = 'super_admin' or task_group_id is null or public.task_workflow_visible(id))
    and (
      (select public.auth_role()) = 'super_admin'
      or (
        (((select public.auth_role()) in ('manager', 'team_lead', 'employee')
          and (assignee_id = (select auth.uid()) or created_by = (select auth.uid()) or assigned_by = (select auth.uid())))
          or public.can_see_task_row(id, ticket_id, client_id, department_id,
            assignee_id, created_by, assigned_by, is_urgent, status, visibility))
        and ((select public.auth_role()) <> 'client' or (ticket_id is not null and visibility = 'public'))
      )
    )
  end
);
notify pgrst, 'reload schema';
commit;
