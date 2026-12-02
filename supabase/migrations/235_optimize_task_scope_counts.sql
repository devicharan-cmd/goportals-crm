-- Keep the task scope badges RLS-respecting while allowing the filtered
-- counters to use their own indexes. The previous filtered aggregate forced
-- every badge count through one broad scan of the visible task relation.

begin;

create index if not exists tasks_assigned_by_status_idx
  on public.tasks (assigned_by, status)
  where assigned_by is not null;

create or replace function public.staff_task_scope_counts()
returns table (
  mine_active_count bigint,
  assigned_by_me_count bigint,
  all_visible_count bigint
)
language sql
stable
set search_path = public
as $$
  select
    (select count(*) from public.tasks task
      where task.assignee_id = auth.uid()
        and task.status not in ('completed', 'cancelled')),
    (select count(*) from public.tasks task
      where task.assigned_by = auth.uid()),
    (select count(*) from public.tasks task);
$$;

revoke all on function public.staff_task_scope_counts() from public, anon;
grant execute on function public.staff_task_scope_counts() to authenticated;

notify pgrst, 'reload schema';

commit;
