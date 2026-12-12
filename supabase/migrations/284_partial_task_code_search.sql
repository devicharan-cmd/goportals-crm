-- Search partial task IDs by their numeric prefix, including GP-, gp and # inputs.

-- Keep the existing RLS, scope, status, ordering, and pagination rules.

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
      and (
        p_task_number is not null or p_query is null
        or (
          case
            when lower(p_query) ~ '^(gp-?|#)?[1-9][0-9]{0,8}$'
              then (
                task.task_number = regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 9
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 8
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 7
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 6
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 5
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 4
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 3
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 2
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 1
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000000
                )
                or task.title ilike '%' || p_query || '%'
              )
            else task.title ilike '%' || p_query || '%'
          end
        )
      )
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
    and (
        p_task_number is not null or p_query is null
        or (
          case
            when lower(p_query) ~ '^(gp-?|#)?[1-9][0-9]{0,8}$'
              then (
                task.task_number = regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 9
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 8
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 7
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 6
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 5
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 4
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 3
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 2
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 1
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000000
                )
                or task.title ilike '%' || p_query || '%'
              )
            else task.title ilike '%' || p_query || '%'
          end
        )
      )
  group by task.status;
$$;

revoke all on function public.staff_task_board_status_counts(text, uuid, uuid, uuid, uuid, date, text, bigint, text) from public, anon;
grant execute on function public.staff_task_board_status_counts(text, uuid, uuid, uuid, uuid, date, text, bigint, text) to authenticated;

create or replace function public.staff_task_board_initial_pages(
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
  with statuses as (
    select unnest(enum_range(null::public.task_status)) as status
  ),
  counts as (
    select task.status, count(*) as task_count
    from public.tasks task
    where
      (
        (p_scope = 'mine' and p_task_number is null and task.assignee_id = auth.uid())
        or (
          (p_scope = 'mine' and p_task_number is null) is not true
          and p_scope = 'assigned'
          and task.assigned_by = auth.uid()
        )
        or (
          (p_scope = 'mine' and p_task_number is null) is not true
          and (p_scope = 'assigned') is not true
          and (p_assignee_id is null or task.assignee_id = p_assignee_id)
        )
      )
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
      and (
        p_task_number is not null or p_query is null
        or (
          case
            when lower(p_query) ~ '^(gp-?|#)?[1-9][0-9]{0,8}$'
              then (
                task.task_number = regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 9
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 8
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 7
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 6
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 5
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 4
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 3
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 2
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 1
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000000
                )
                or task.title ilike '%' || p_query || '%'
              )
            else task.title ilike '%' || p_query || '%'
          end
        )
      )
    group by task.status
  )
  select
    statuses.status,
    coalesce(counts.task_count, 0) as task_count,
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
  from statuses
  left join counts on counts.status = statuses.status
  left join lateral (
    select task.*
    from public.tasks task
    where task.status = statuses.status
      and (
        (p_scope = 'mine' and p_task_number is null and task.assignee_id = auth.uid())
        or (
          (p_scope = 'mine' and p_task_number is null) is not true
          and p_scope = 'assigned'
          and task.assigned_by = auth.uid()
        )
        or (
          (p_scope = 'mine' and p_task_number is null) is not true
          and (p_scope = 'assigned') is not true
          and (p_assignee_id is null or task.assignee_id = p_assignee_id)
        )
      )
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
      and (
        p_task_number is not null or p_query is null
        or (
          case
            when lower(p_query) ~ '^(gp-?|#)?[1-9][0-9]{0,8}$'
              then (
                task.task_number = regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 9
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 8
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 7
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 6
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 5
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 4
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 3
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 2
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 1
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000000
                )
                or task.title ilike '%' || p_query || '%'
              )
            else task.title ilike '%' || p_query || '%'
          end
        )
      )
    order by task.is_urgent desc, task.due_date asc nulls last, task.created_at desc, task.id asc
    limit greatest(1, least(coalesce(p_page_size, 20), 100)) + 1
  ) task on true
  left join public.clients client on client.id = task.client_id
  left join public.platforms platform on platform.id = task.platform_id
  left join public.departments department on department.id = task.department_id
  group by statuses.status, counts.task_count;
$$;

revoke all on function public.staff_task_board_initial_pages(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) from public, anon;
grant execute on function public.staff_task_board_initial_pages(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) to authenticated;

create or replace function public.staff_task_board_initial_pages_scoped(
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
  with statuses as (
    select unnest(enum_range(null::public.task_status)) as status
  ),
  scoped_tasks as materialized (
    select task.* from public.tasks task
    where p_scope = 'mine' and task.assignee_id = (select auth.uid())
    union all
    select task.* from public.tasks task
    where p_scope = 'assigned' and task.assigned_by = (select auth.uid())
  ),
  filtered_tasks as materialized (
    select task.* from scoped_tasks task
    where (p_client_id is null or task.client_id = p_client_id)
      and (p_department_id is null or task.department_id = p_department_id)
      and (
        p_due_date is null
        or (p_date_by = 'assigned' and task.assigned_at >= p_due_date and task.assigned_at < p_due_date + interval '1 day')
        or (p_date_by = 'completed' and task.closed_at >= p_due_date and task.closed_at < p_due_date + interval '1 day')
        or (p_date_by = 'due' and task.due_date = p_due_date)
      )
      and (p_task_number is null or task.task_number = p_task_number)
      and (
        p_task_number is not null or p_query is null
        or (
          case
            when lower(p_query) ~ '^(gp-?|#)?[1-9][0-9]{0,8}$'
              then (
                task.task_number = regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 9
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 8
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 7
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 6
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 5
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 4
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 3
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 2
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 1
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000000
                )
                or task.title ilike '%' || p_query || '%'
              )
            else task.title ilike '%' || p_query || '%'
          end
        )
      )
  ),
  counts as (
    select task.status, count(*) as task_count
    from filtered_tasks task
    group by task.status
  )
  select
    statuses.status,
    coalesce(counts.task_count, 0) as task_count,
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
  from statuses
  left join counts on counts.status = statuses.status
  left join lateral (
    select task.*
    from filtered_tasks task
    where task.status = statuses.status
    order by task.is_urgent desc, task.due_date asc nulls last, task.created_at desc, task.id asc
    limit greatest(1, least(coalesce(p_page_size, 20), 100)) + 1
  ) task on true
  left join public.clients client on client.id = task.client_id
  left join public.platforms platform on platform.id = task.platform_id
  left join public.departments department on department.id = task.department_id
  group by statuses.status, counts.task_count;
$$;

revoke all on function public.staff_task_board_initial_pages_scoped(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) from public, anon;
grant execute on function public.staff_task_board_initial_pages_scoped(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) to authenticated;

create or replace function public.staff_task_board_initial_pages_all(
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
  with statuses as (
    select unnest(enum_range(null::public.task_status)) as status
  ),
  filtered_tasks as materialized (
    select task.* from public.tasks task
    where (p_assignee_id is null or task.assignee_id = p_assignee_id)
      and (p_assigned_by is null or task.assigned_by = p_assigned_by)
      and (p_client_id is null or task.client_id = p_client_id)
      and (p_department_id is null or task.department_id = p_department_id)
      and (
        p_due_date is null
        or (p_date_by = 'assigned' and task.assigned_at >= p_due_date and task.assigned_at < p_due_date + interval '1 day')
        or (p_date_by = 'completed' and task.closed_at >= p_due_date and task.closed_at < p_due_date + interval '1 day')
        or (p_date_by = 'due' and task.due_date = p_due_date)
      )
      and (p_task_number is null or task.task_number = p_task_number)
      and (
        p_task_number is not null or p_query is null
        or (
          case
            when lower(p_query) ~ '^(gp-?|#)?[1-9][0-9]{0,8}$'
              then (
                task.task_number = regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 9
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 8
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 7
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 6
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 5
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 4
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 3
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 10000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 10000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 2
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 100000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 100000000
                )
                or (
                  length(regexp_replace(lower(p_query), '^(gp-?|#)', '')) <= 1
                  and task.task_number >= regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint * 1000000000
                  and task.task_number < (regexp_replace(lower(p_query), '^(gp-?|#)', '')::bigint + 1) * 1000000000
                )
                or task.title ilike '%' || p_query || '%'
              )
            else task.title ilike '%' || p_query || '%'
          end
        )
      )
  ),
  counts as (
    select task.status, count(*) as task_count
    from filtered_tasks task
    group by task.status
  )
  select
    statuses.status,
    coalesce(counts.task_count, 0) as task_count,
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
  from statuses
  left join counts on counts.status = statuses.status
  left join lateral (
    select task.*
    from filtered_tasks task
    where task.status = statuses.status
    order by task.is_urgent desc, task.due_date asc nulls last, task.created_at desc, task.id asc
    limit greatest(1, least(coalesce(p_page_size, 20), 100)) + 1
  ) task on true
  left join public.clients client on client.id = task.client_id
  left join public.platforms platform on platform.id = task.platform_id
  left join public.departments department on department.id = task.department_id
  group by statuses.status, counts.task_count;
$$;

revoke all on function public.staff_task_board_initial_pages_all(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) from public, anon;
grant execute on function public.staff_task_board_initial_pages_all(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
