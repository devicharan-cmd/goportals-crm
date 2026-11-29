-- Support the per-status Kanban cursors used by /tasks.
-- Each index matches one scope while preserving the board's card order.
-- This is additive and safe to run on an existing database.

create index if not exists tasks_kanban_status_order_idx
  on public.tasks (status, is_urgent desc, due_date asc nulls last, created_at desc, id asc);

create index if not exists tasks_kanban_assignee_status_order_idx
  on public.tasks (assignee_id, status, is_urgent desc, due_date asc nulls last, created_at desc, id asc)
  where assignee_id is not null;

create index if not exists tasks_kanban_assigned_by_status_order_idx
  on public.tasks (assigned_by, status, is_urgent desc, due_date asc nulls last, created_at desc, id asc)
  where assigned_by is not null;

-- One RLS-respecting grouped count replaces eight independent exact-count
-- requests when the Kanban board first opens or its filters change.
create or replace function public.staff_task_board_status_counts(
  p_scope text,
  p_assignee_id uuid default null,
  p_assigned_by uuid default null,
  p_client_id uuid default null,
  p_department_id uuid default null,
  p_due_date date default null,
  p_date_by text default 'due',
  p_task_number bigint default null,
  p_query text default null
)
returns table (status public.task_status, task_count bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select task.status, count(*) as task_count
  from public.tasks task
  where
    case
      when p_scope = 'mine' and p_task_number is null then task.assignee_id = auth.uid()
      when p_scope = 'assigned' then task.assigned_by = auth.uid()
      else p_assignee_id is null or task.assignee_id = p_assignee_id
    end
    and (p_scope <> 'all' or p_assigned_by is null or task.assigned_by = p_assigned_by)
    and (p_client_id is null or task.client_id = p_client_id)
    and (p_department_id is null or task.department_id = p_department_id)
    and (
      p_due_date is null
      or (p_date_by = 'assigned' and task.assigned_at >= p_due_date and task.assigned_at < p_due_date + interval '1 day')
      or (p_date_by = 'completed' and task.closed_at >= p_due_date and task.closed_at < p_due_date + interval '1 day')
      or (p_date_by = 'due' and task.due_date = p_due_date)
    )
    and (p_task_number is null or task.task_number = p_task_number)
    and (p_task_number is not null or p_query is null or task.title ilike '%' || p_query || '%')
  group by task.status;
$$;

revoke all on function public.staff_task_board_status_counts(text, uuid, uuid, uuid, uuid, date, text, bigint, text) from public, anon;
grant execute on function public.staff_task_board_status_counts(text, uuid, uuid, uuid, uuid, date, text, bigint, text) to authenticated;

notify pgrst, 'reload schema';
