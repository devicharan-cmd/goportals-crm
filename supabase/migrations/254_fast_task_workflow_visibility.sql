-- Avoid evaluating grouped-task workflow queries for ordinary tasks.
-- Visibility outcomes are unchanged; grouped tasks retain the same active-copy rules.

begin;

create or replace function public.task_workflow_visible(p_task_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_task record;
  v_active_task_id uuid;
begin
  select id, task_group_id, assignee_id, created_by, assigned_by
    into v_task
    from public.tasks
   where id = p_task_id;

  if not found then
    return false;
  end if;

  -- Single-assignee tasks never need the grouped workflow checks below.
  if v_task.task_group_id is null
     or public.auth_role() = 'super_admin'
     or v_task.assignee_id = auth.uid()
     or v_task.created_by = auth.uid()
     or v_task.assigned_by = auth.uid() then
    return true;
  end if;

  select task.id
    into v_active_task_id
    from public.tasks task
   where task.task_group_id = v_task.task_group_id
     and task.status = 'changes_requested'
   order by task.assignee_sequence desc nulls last
   limit 1;

  if not found then
    select task.id
      into v_active_task_id
      from public.tasks task
     where task.task_group_id = v_task.task_group_id
       and task.status not in ('completed', 'cancelled')
     order by task.assignee_sequence
     limit 1;
  end if;

  if not found then
    select task.id
      into v_active_task_id
      from public.tasks task
     where task.task_group_id = v_task.task_group_id
     order by task.assignee_sequence desc nulls last
     limit 1;
  end if;

  return v_active_task_id = v_task.id;
end;
$$;

revoke all on function public.task_workflow_visible(uuid) from public, anon;
grant execute on function public.task_workflow_visible(uuid) to authenticated;

-- Single tasks and Super Admin reads already pass the workflow check. Let
-- PostgreSQL short-circuit those branches without calling the helper per row.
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
      public.can_see_task_row(
        id, ticket_id, client_id, department_id, assignee_id,
        created_by, assigned_by, is_urgent, status, visibility
      )
      and (public.auth_role() <> 'client' or (ticket_id is not null and visibility = 'public'))
    )
  )
);

notify pgrst, 'reload schema';

commit;
