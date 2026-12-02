-- Keep the monthly report's date-window scans and grouping lookups index-backed.
-- These indexes do not change rows, report logic, RLS, or authorization.

create index if not exists tasks_report_created_idx
  on public.tasks (created_at, client_id, assignee_id)
  include (closed_at, due_at);

create index if not exists tasks_report_closed_idx
  on public.tasks (closed_at, client_id, assignee_id)
  include (created_at, due_at)
  where closed_at is not null;

create index if not exists tickets_report_created_idx
  on public.tickets (created_at, client_id)
  include (closed_at);

create index if not exists tickets_report_closed_idx
  on public.tickets (closed_at, client_id)
  include (created_at)
  where closed_at is not null;

create index if not exists time_logs_report_date_profile_idx
  on public.time_logs (logged_date, profile_id)
  include (hours);
