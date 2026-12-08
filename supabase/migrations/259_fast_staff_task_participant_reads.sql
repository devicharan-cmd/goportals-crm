-- Current assignees, creators, and assigners are already task participants.
-- Check their row columns before calling the history-aware visibility helper.
-- The remaining branch preserves visibility for former participants and roles.
begin;

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (
  (
    public.auth_role() = 'super_admin'
    or task_group_id is null
    or public.task_workflow_visible(id)
  )
  and (
    public.auth_role() = 'super_admin'
    or (
      (
        (
          public.auth_role() in ('manager', 'team_lead', 'employee')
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
      and (public.auth_role() <> 'client' or (ticket_id is not null and visibility = 'public'))
    )
  )
);

notify pgrst, 'reload schema';
commit;
