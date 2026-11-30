-- Serve interactive task list/board view changes in one database round trip.
-- The functions enforce the staff boundary themselves and still run with the
-- caller's RLS permissions.

begin;

create or replace function public.staff_task_list_page(
  p_scope text,
  p_status text default 'all',
  p_assignee_id uuid default null,
  p_assigned_by uuid default null,
  p_client_id uuid default null,
  p_department_id uuid default null,
  p_due_date date default null,
  p_date_by text default 'due',
  p_task_number bigint default null,
  p_query text default null,
  p_cursor_id uuid default null,
  p_cursor_is_urgent boolean default null,
  p_cursor_due_date date default null,
  p_cursor_created_at timestamptz default null,
  p_page_size integer default 50
)
returns table (tasks jsonb)
language sql
stable
security invoker
set search_path = public
as $$
  with permitted as (
    select task.*
    from public.tasks task
    where public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
      and case
        when p_scope = 'mine' and p_task_number is null then task.assignee_id = auth.uid()
        when p_scope = 'assigned' then task.assigned_by = auth.uid()
        else p_assignee_id is null or task.assignee_id = p_assignee_id
      end
      and (p_scope <> 'all' or p_assigned_by is null or task.assigned_by = p_assigned_by)
      and (
        p_task_number is not null
        or p_status = 'all'
        or (p_status = 'active' and task.status not in ('completed', 'cancelled'))
        or task.status::text = p_status
      )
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
  ),
  page as (
    select task.*
    from permitted task
    where p_cursor_id is null
      or (
        (p_cursor_is_urgent and not task.is_urgent)
        or (
          task.is_urgent = p_cursor_is_urgent
          and (
            (p_cursor_due_date is not null and (
              task.due_date > p_cursor_due_date
              or task.due_date is null
              or (task.due_date = p_cursor_due_date and (
                task.created_at < p_cursor_created_at
                or (task.created_at = p_cursor_created_at and task.id > p_cursor_id)
              ))
            ))
            or (p_cursor_due_date is null and task.due_date is null and (
              task.created_at < p_cursor_created_at
              or (task.created_at = p_cursor_created_at and task.id > p_cursor_id)
            ))
          )
        )
      )
    order by task.is_urgent desc, task.due_date asc nulls last, task.created_at desc, task.id asc
    limit greatest(1, least(coalesce(p_page_size, 50), 100)) + 1
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', task.id,
          'task_number', task.task_number,
          'client_id', task.client_id,
          'ticket_id', task.ticket_id,
          'title', task.title,
          'status', task.status,
          'priority', task.priority,
          'is_urgent', task.is_urgent,
          'source', task.source,
          'visibility', task.visibility,
          'is_scheduled', task.is_scheduled,
          'schedule_id', task.schedule_id,
          'platform_ids', task.platform_ids,
          'due_date', task.due_date,
          'due_at', task.due_at,
          'created_at', task.created_at,
          'closed_at', task.closed_at,
          'assignee_id', task.assignee_id,
          'assigned_by', task.assigned_by,
          'created_by', task.created_by,
          'task_group_id', task.task_group_id,
          'assignee_sequence', task.assignee_sequence,
          'client', case when client.id is null then null else jsonb_build_object('company_name', client.company_name) end,
          'platform', case when platform.id is null then null else jsonb_build_object('name', platform.name) end,
          'department', case when department.id is null then null else jsonb_build_object('name', department.name) end
        )
        order by task.is_urgent desc, task.due_date asc nulls last, task.created_at desc, task.id asc
      ) filter (where task.id is not null),
      '[]'::jsonb
    ) as tasks
  from page task
  left join public.clients client on client.id = task.client_id
  left join public.platforms platform on platform.id = task.platform_id
  left join public.departments department on department.id = task.department_id;
$$;

revoke all on function public.staff_task_list_page(text, text, uuid, uuid, uuid, uuid, date, text, bigint, text, uuid, boolean, date, timestamptz, integer) from public, anon;
grant execute on function public.staff_task_list_page(text, text, uuid, uuid, uuid, uuid, date, text, bigint, text, uuid, boolean, date, timestamptz, integer) to authenticated;

create or replace function public.staff_task_board_initial_pages_fast(
  p_scope text,
  p_assignee_id uuid default null,
  p_assigned_by uuid default null,
  p_client_id uuid default null,
  p_department_id uuid default null,
  p_due_date date default null,
  p_date_by text default 'due',
  p_task_number bigint default null,
  p_query text default null,
  p_page_size integer default 20
)
returns table (status public.task_status, task_count bigint, tasks jsonb)
language sql
stable
security invoker
set search_path = public
as $$
  select pages.status, pages.task_count, pages.tasks
  from public.staff_task_board_initial_pages(
    p_scope,
    p_assignee_id,
    p_assigned_by,
    p_client_id,
    p_department_id,
    p_due_date,
    p_date_by,
    p_task_number,
    p_query,
    p_page_size
  ) pages
  where public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee');
$$;

revoke all on function public.staff_task_board_initial_pages_fast(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) from public, anon;
grant execute on function public.staff_task_board_initial_pages_fast(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
