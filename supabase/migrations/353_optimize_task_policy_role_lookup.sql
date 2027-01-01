-- Evaluate the authenticated role once per policy query instead of once per task.
-- The visibility predicates remain identical to migration 259.
begin;

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (
  (
    (select public.auth_role()) = 'super_admin'
    or task_group_id is null
    or public.task_workflow_visible(id)
  )
  and (
    (select public.auth_role()) = 'super_admin'
    or (
      (
        (
          (select public.auth_role()) in ('manager', 'team_lead', 'employee')
          and (
            assignee_id = (select auth.uid())
            or created_by = (select auth.uid())
            or assigned_by = (select auth.uid())
          )
        )
        or public.can_see_task_row(
          id, ticket_id, client_id, department_id, assignee_id,
          created_by, assigned_by, is_urgent, status, visibility
        )
      )
      and ((select public.auth_role()) <> 'client' or (ticket_id is not null and visibility = 'public'))
    )
  )
);

notify pgrst, 'reload schema';
commit;
