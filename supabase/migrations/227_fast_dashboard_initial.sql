-- Return the data rendered by the initial staff dashboard in one
-- RLS-respecting request. This only combines existing reads; it does not
-- change task, ticket, profile, or client visibility.

begin;

create or replace function public.staff_dashboard_task_summary(p_task public.tasks)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'id', p_task.id,
    'task_number', p_task.task_number,
    'client_id', p_task.client_id,
    'ticket_id', p_task.ticket_id,
    'title', p_task.title,
    'status', p_task.status,
    'priority', p_task.priority,
    'is_urgent', p_task.is_urgent,
    'source', p_task.source,
    'visibility', p_task.visibility,
    'is_scheduled', p_task.is_scheduled,
    'schedule_id', p_task.schedule_id,
    'platform_ids', p_task.platform_ids,
    'due_date', p_task.due_date,
    'due_at', p_task.due_at,
    'created_at', p_task.created_at,
    'closed_at', p_task.closed_at,
    'assignee_id', p_task.assignee_id,
    'assigned_by', p_task.assigned_by,
    'created_by', p_task.created_by,
    'task_group_id', p_task.task_group_id,
    'assignee_sequence', p_task.assignee_sequence,
    'estimated_hours', p_task.estimated_hours,
    'client', case when client.id is null then null else jsonb_build_object('company_name', client.company_name) end,
    'platform', case when platform.id is null then null else jsonb_build_object('name', platform.name) end,
    'department', case when department.id is null then null else jsonb_build_object('name', department.name) end
  )
  from (select p_task) task_row
  left join public.clients client on client.id = p_task.client_id
  left join public.platforms platform on platform.id = p_task.platform_id
  left join public.departments department on department.id = p_task.department_id;
$$;

create or replace function public.staff_dashboard_initial(p_today date)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with actor as (
    select auth.uid() as id, auth_role()::text as role
  )
  select jsonb_build_object(
    'mine', coalesce((
      select jsonb_agg(public.staff_dashboard_task_summary(task))
      from (
        select task.* from public.tasks task, actor
        where task.assignee_id = actor.id
          and task.status not in ('completed', 'cancelled')
        order by task.due_date asc nulls last
        limit 50
      ) task
    ), '[]'::jsonb),
    'due_today', case when (select role from actor) = 'employee' then coalesce((
      select jsonb_agg(public.staff_dashboard_task_summary(task))
      from (
        select task.* from public.tasks task, actor
        where task.assignee_id = actor.id
          and task.status not in ('completed', 'cancelled')
          and task.due_date = p_today
        order by task.priority, task.created_at desc
        limit 50
      ) task
    ), '[]'::jsonb) else '[]'::jsonb end,
    'urgent', coalesce((
      select jsonb_agg(public.staff_dashboard_task_summary(task))
      from (
        select task.* from public.tasks task
        where task.is_urgent
          and task.assignee_id is null
          and task.status not in ('completed', 'cancelled')
        order by task.priority, task.created_at
        limit 5
      ) task
    ), '[]'::jsonb),
    'requests', case when (select role from actor) in ('super_admin', 'manager', 'team_lead') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ticket.id,
        'ticket_number', ticket.ticket_number,
        'client_id', ticket.client_id,
        'category', ticket.category,
        'subject', ticket.subject,
        'priority', ticket.priority,
        'is_urgent', ticket.is_urgent,
        'status', ticket.status,
        'created_at', ticket.created_at,
        'client', case when client.id is null then null else jsonb_build_object('id', client.id, 'company_name', client.company_name) end
      ))
      from (
        select ticket.* from public.tickets ticket
        where ticket.status = 'unassigned'
        order by ticket.created_at desc
        limit 6
      ) ticket
      left join public.clients client on client.id = ticket.client_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'people', case when (select role from actor) in ('super_admin', 'manager') then coalesce((
      select jsonb_agg(jsonb_build_object('id', profile.id, 'full_name', profile.full_name, 'avatar_url', profile.avatar_url))
      from public.profiles profile
    ), '[]'::jsonb) else '[]'::jsonb end,
    'working', case when (select role from actor) in ('super_admin', 'manager') then coalesce((
      select jsonb_agg(public.staff_dashboard_task_summary(task))
      from (
        select task.* from public.tasks task
        where task.status not in ('completed', 'cancelled')
        order by task.is_urgent desc, task.due_date asc nulls last
        limit 15
      ) task
    ), '[]'::jsonb) else '[]'::jsonb end,
    'done', case when (select role from actor) in ('super_admin', 'manager') then coalesce((
      select jsonb_agg(public.staff_dashboard_task_summary(task))
      from (
        select task.* from public.tasks task
        where task.status = 'completed'
        order by task.closed_at desc nulls last
        limit 15
      ) task
    ), '[]'::jsonb) else '[]'::jsonb end,
    'my_completed', case when (select role from actor) = 'employee' then coalesce((
      select jsonb_agg(public.staff_dashboard_task_summary(task))
      from (
        select task.* from public.tasks task, actor
        where task.assignee_id = actor.id
          and task.status = 'completed'
        order by task.closed_at desc nulls last
        limit 15
      ) task
    ), '[]'::jsonb) else '[]'::jsonb end,
    'counts', coalesce((select to_jsonb(counts) from public.staff_dashboard_counts(p_today) counts), '{}'::jsonb)
  );
$$;

revoke all on function public.staff_dashboard_task_summary(public.tasks) from public, anon;
grant execute on function public.staff_dashboard_task_summary(public.tasks) to authenticated;
revoke all on function public.staff_dashboard_initial(date) from public, anon;
grant execute on function public.staff_dashboard_initial(date) to authenticated;

notify pgrst, 'reload schema';

commit;
