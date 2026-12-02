-- Keep dashboard counters RLS-respecting while allowing each counter to use
-- the narrow partial index for its own predicate. The previous implementation
-- combined all task counters into one filtered aggregate, which forced a broad
-- task scan before the dashboard response could be returned.

begin;

create index if not exists tasks_dashboard_assignee_status_idx
  on public.tasks (assignee_id, status)
  where status not in ('completed', 'cancelled');

create index if not exists clients_pending_status_idx
  on public.clients (status)
  where status = 'pending';

create or replace function public.staff_dashboard_counts(p_today date)
returns table (
  my_open_count bigint,
  due_today_count bigint,
  urgent_waiting_count bigint,
  unassigned_ticket_count bigint,
  pending_client_count bigint,
  working_count bigint,
  done_count bigint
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
      where task.assignee_id = auth.uid()
        and task.status not in ('completed', 'cancelled')
        and task.due_date = p_today),
    (select count(*) from public.tasks task
      where task.is_urgent
        and task.assignee_id is null
        and task.status not in ('completed', 'cancelled')),
    (select count(*) from public.tickets ticket
      where ticket.status = 'unassigned'),
    (select count(*) from public.clients client
      where client.status = 'pending'),
    (select count(*) from public.tasks task
      where task.status not in ('completed', 'cancelled')),
    (select count(*) from public.tasks task
      where task.status = 'completed');
$$;

revoke all on function public.staff_dashboard_counts(date) from public, anon;
grant execute on function public.staff_dashboard_counts(date) to authenticated;

notify pgrst, 'reload schema';

commit;
