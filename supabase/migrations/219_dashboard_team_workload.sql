-- The team-lead dashboard displays workload totals plus short task previews.
-- Aggregate the totals in Postgres rather than downloading every open task to
-- calculate them in Next.js as task volume grows.
create index if not exists tasks_team_workload_assignee_idx
  on public.tasks (assignee_id)
  include (estimated_hours)
  where assignee_id is not null
    and status not in ('completed', 'cancelled');

create or replace function public.staff_team_workload(p_assignee_ids uuid[])
returns table (
  assignee_id uuid,
  open_task_count bigint,
  estimated_hours numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    task.assignee_id,
    count(*) as open_task_count,
    coalesce(sum(coalesce(task.estimated_hours, 3)), 0) as estimated_hours
  from public.tasks task
  where task.assignee_id = any(p_assignee_ids)
    and task.status not in ('completed', 'cancelled')
  group by task.assignee_id;
$$;

revoke all on function public.staff_team_workload(uuid[]) from public, anon;
grant execute on function public.staff_team_workload(uuid[]) to authenticated;

notify pgrst, 'reload schema';
