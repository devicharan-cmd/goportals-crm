-- Read-path indexes for the staff Team, Settings, and Admin Users routes.
-- These support existing filters/aggregations only; no data or behavior changes.

create index if not exists department_members_profile_department_idx
  on public.department_members (profile_id, department_id);

create index if not exists department_members_department_profile_idx
  on public.department_members (department_id, profile_id);

create index if not exists tasks_team_summary_assignee_status_idx
  on public.tasks (assignee_id, status, closed_at)
  include (estimated_hours, due_at)
  where assignee_id is not null;
