-- Support the unchanged dashboard previews and task board ordering with
-- indexes that match their RLS-visible status/assignee predicates.
begin;

create index if not exists tasks_dashboard_open_assignee_due_idx
  on public.tasks (assignee_id, is_urgent desc, due_date asc, created_at desc, id asc)
  where status not in ('completed', 'cancelled');

create index if not exists tasks_dashboard_open_urgent_idx
  on public.tasks (is_urgent, assignee_id, priority, created_at asc, id asc)
  where status not in ('completed', 'cancelled');

create index if not exists tasks_dashboard_completed_closed_idx
  on public.tasks (status, closed_at desc, id asc)
  where status = 'completed';

create index if not exists tickets_dashboard_status_created_idx
  on public.tickets (status, created_at desc, id asc);

notify pgrst, 'reload schema';
commit;
