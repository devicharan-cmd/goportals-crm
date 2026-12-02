-- Make the Team workload aggregate index-only for its two independent sets:
-- open work and recently completed work. The returned columns and visibility
-- remain unchanged; this only avoids the OR-filtered broad task scan.

begin;

create index if not exists tasks_team_summary_open_assignee_idx
  on public.tasks (assignee_id)
  include (estimated_hours, due_at)
  where status not in ('completed', 'cancelled');

create index if not exists tasks_team_summary_completed_assignee_idx
  on public.tasks (assignee_id, closed_at)
  where status = 'completed';

create or replace function public.team_task_summary(p_month_start timestamptz, p_today date)
returns table (
  profile_id uuid,
  open_task_count bigint,
  open_estimated_hours numeric,
  overdue_task_count bigint,
  completed_this_month bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with open_work as (
    select
      task.assignee_id as profile_id,
      count(*)::bigint as open_task_count,
      coalesce(sum(coalesce(task.estimated_hours, 3)), 0) as open_estimated_hours,
      count(*) filter (where task.due_at < now())::bigint as overdue_task_count,
      0::bigint as completed_this_month
    from public.tasks task
    where task.assignee_id is not null
      and task.status not in ('completed', 'cancelled')
    group by task.assignee_id
  ),
  completed_work as (
    select
      task.assignee_id as profile_id,
      0::bigint as open_task_count,
      0::numeric as open_estimated_hours,
      0::bigint as overdue_task_count,
      count(*)::bigint as completed_this_month
    from public.tasks task
    where task.assignee_id is not null
      and task.status = 'completed'
      and task.closed_at >= p_month_start
    group by task.assignee_id
  )
  select
    rows.profile_id,
    sum(rows.open_task_count)::bigint,
    sum(rows.open_estimated_hours),
    sum(rows.overdue_task_count)::bigint,
    sum(rows.completed_this_month)::bigint
  from (
    select * from open_work
    union all
    select * from completed_work
  ) rows
  group by rows.profile_id;
$$;

revoke all on function public.team_task_summary(timestamptz, date) from public, anon;
grant execute on function public.team_task_summary(timestamptz, date) to authenticated;

notify pgrst, 'reload schema';

commit;
