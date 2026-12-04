-- Restore the original client "New request" flow without changing staff or
-- ticket task permissions. Client requests are created through these guarded
-- RPCs and remain public to their owning client.

create or replace function public.create_client_task_request(
  p_title text,
  p_description text default null,
  p_type public.task_type default 'request',
  p_priority public.task_priority default 'P3',
  p_platform_id uuid default null,
  p_service_id uuid default null,
  p_due_date date default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_client_id uuid;
  v_task_id uuid;
begin
  if auth_role() is distinct from 'client' then
    raise exception 'Only client accounts can create client requests';
  end if;

  v_client_id := my_client_id();
  if v_client_id is null then
    raise exception 'Your client account is not linked to a company';
  end if;
  if nullif(trim(coalesce(p_title, '')), '') is null then
    raise exception 'Title is required';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
  insert into public.tasks (
    client_id, title, description, type, status, priority, is_urgent,
    source, visibility, platform_id, service_id, department_id, due_date,
    estimated_hours, created_by, assignee_id, assigned_by
  ) values (
    v_client_id,
    trim(p_title),
    nullif(trim(coalesce(p_description, '')), ''),
    coalesce(p_type, 'request'),
    'todo',
    coalesce(p_priority, 'P3'),
    false,
    'client',
    'public',
    p_platform_id,
    p_service_id,
    (select s.department_id from public.services s where s.id = p_service_id),
    p_due_date,
    3,
    auth.uid(),
    null,
    null
  ) returning id into v_task_id;
  perform set_config('app.bypass_guard', '', true);
  return v_task_id;
exception when others then
  perform set_config('app.bypass_guard', '', true);
  raise;
end
$$;

revoke all on function public.create_client_task_request(text, text, public.task_type, public.task_priority, uuid, uuid, date) from public, anon;
grant execute on function public.create_client_task_request(text, text, public.task_type, public.task_priority, uuid, uuid, date) to authenticated;

-- Keep the existing assignee requirement for staff tasks, but allow the
-- original client-created request shape (which intentionally starts unassigned).
create or replace function public.require_task_assignee_on_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.assignee_id is null
     and not (new.source = 'client' and auth_role() = 'client') then
    raise exception using
      errcode = '23514',
      message = 'Please select an assignee before creating the task.';
  end if;
  return new;
end
$$;

-- Include the old client-created requests alongside ticket-linked tasks in the
-- existing portal task view. Ticket visibility rules remain unchanged.
drop function if exists public.client_ticket_tasks(uuid, integer);

create or replace function public.client_ticket_tasks(
  p_task_id uuid default null,
  p_task_number integer default null
) returns table (
  id uuid,
  task_number bigint,
  title text,
  description text,
  status public.task_status,
  priority public.task_priority,
  is_urgent boolean,
  source public.task_source,
  due_date date,
  assignee_id uuid,
  assigned_by uuid,
  created_by uuid,
  client jsonb,
  platform jsonb,
  department jsonb,
  created_at timestamptz,
  ticket_id uuid,
  ticket jsonb
)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth_role() is distinct from 'client' then
    raise exception 'This view is only available to client accounts';
  end if;

  return query
  select
    t.id,
    t.task_number,
    t.title,
    case when t.assignee_id = auth.uid() or t.created_by = auth.uid() then t.description else null end,
    t.status,
    t.priority,
    t.is_urgent,
    t.source,
    t.due_date,
    t.assignee_id,
    t.assigned_by,
    t.created_by,
    jsonb_build_object('company_name', c.company_name),
    case when p.id is null then null else jsonb_build_object('name', p.name) end,
    case when d.id is null then null else jsonb_build_object('name', d.name) end,
    t.created_at,
    t.ticket_id,
    case when k.id is null then null
         else jsonb_build_object('id', k.id, 'ticket_number', k.ticket_number, 'subject', k.subject)
    end
  from public.tasks t
  join public.clients c on c.id = t.client_id
  left join public.platforms p on p.id = t.platform_id
  left join public.departments d on d.id = t.department_id
  left join public.tickets k on k.id = t.ticket_id
  where t.client_id = my_client_id()
    and (
      (t.ticket_id is not null and can_see_ticket(t.ticket_id))
      or (t.ticket_id is null and t.source = 'client' and t.created_by = auth.uid())
    )
    and (p_task_id is null or t.id = p_task_id)
    and (p_task_number is null or t.task_number = p_task_number)
  order by t.created_at desc;
end
$$;

revoke execute on function public.client_ticket_tasks(uuid, integer) from anon, public;
grant execute on function public.client_ticket_tasks(uuid, integer) to authenticated;
