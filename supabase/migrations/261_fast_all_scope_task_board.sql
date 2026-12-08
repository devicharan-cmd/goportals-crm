-- Read the RLS-visible task set once for the all-scope board. The previous
-- function repeats the same visibility scan for counts and every status page.
-- Keep the original RPC for exact task-number searches and other scopes.

begin;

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
      and (p_task_number is not null or p_query is null or task.title ilike '%' || p_query || '%')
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
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if public.auth_role() not in ('super_admin', 'manager', 'team_lead', 'employee') then
    return;
  end if;

  if p_scope in ('mine', 'assigned') and p_task_number is null then
    return query
      select page.status, page.task_count, page.tasks
      from public.staff_task_board_initial_pages_scoped(
        p_scope, p_assignee_id, p_assigned_by, p_client_id,
        p_department_id, p_due_date, p_date_by, p_task_number,
        p_query, p_page_size
      ) page;
  elsif p_scope = 'all' and p_task_number is null then
    return query
      select page.status, page.task_count, page.tasks
      from public.staff_task_board_initial_pages_all(
        p_scope, p_assignee_id, p_assigned_by, p_client_id,
        p_department_id, p_due_date, p_date_by, p_task_number,
        p_query, p_page_size
      ) page;
  else
    return query
      select page.status, page.task_count, page.tasks
      from public.staff_task_board_initial_pages(
        p_scope, p_assignee_id, p_assigned_by, p_client_id,
        p_department_id, p_due_date, p_date_by, p_task_number,
        p_query, p_page_size
      ) page;
  end if;
end;
$$;

revoke all on function public.staff_task_board_initial_pages_fast(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) from public, anon;
grant execute on function public.staff_task_board_initial_pages_fast(text, uuid, uuid, uuid, uuid, date, text, bigint, text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
