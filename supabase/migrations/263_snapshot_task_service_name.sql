-- Keep the selected service label on each task so catalog renames do not
-- rewrite the service shown for previously created work.
begin;

alter table public.tasks
  add column if not exists service_name_snapshot text;

-- Existing task rows can only be backfilled from the current catalog label;
-- no service-name history was stored before this migration.
alter table public.tasks disable trigger tasks_c_updated_at;
update public.tasks task
   set service_name_snapshot = service.name
  from public.services service
 where task.service_id = service.id
   and task.service_name_snapshot is distinct from service.name;
alter table public.tasks enable trigger tasks_c_updated_at;

-- Capture the catalog label when a schedule is created or its selected service
-- changes. Preserve the previous snapshot on unrelated schedule edits.
create or replace function public.snapshot_task_schedule_service_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_service_id uuid;
  v_service_name text;
begin
  v_service_id := nullif(new.task_payload->>'service_id', '')::uuid;
  if tg_op = 'UPDATE'
     and v_service_id is not distinct from nullif(old.task_payload->>'service_id', '')::uuid then
    v_service_name := old.task_payload->>'service_name_snapshot';
  end if;

  if v_service_name is null and v_service_id is not null then
    select service.name into v_service_name
    from public.services service
    where service.id = v_service_id;
  end if;

  new.task_payload := jsonb_set(
    coalesce(new.task_payload, '{}'::jsonb),
    '{service_name_snapshot}',
    coalesce(to_jsonb(v_service_name), 'null'::jsonb),
    true
  );
  return new;
end
$$;

drop trigger if exists task_schedules_snapshot_service_name on public.task_schedules;
create trigger task_schedules_snapshot_service_name
  before insert or update of task_payload on public.task_schedules
  for each row execute function public.snapshot_task_schedule_service_name();

-- Backfill pending schedule payloads without changing their schedule times or
-- run counts. Past catalog labels cannot be reconstructed if they were renamed.
update public.task_schedules schedule
   set task_payload = jsonb_set(
     coalesce(schedule.task_payload, '{}'::jsonb),
     '{service_name_snapshot}',
     coalesce((
       select to_jsonb(service.name)
       from public.services service
       where service.id = nullif(schedule.task_payload->>'service_id', '')::uuid
     ), 'null'::jsonb),
     true
   )
 where not (schedule.task_payload ? 'service_name_snapshot');

-- Capture the service name on initial insert and when the task's selected
-- service changes. Multi-assignee copies inherit the first task's snapshot;
-- scheduled occurrences inherit the schedule's saved snapshot.
create or replace function public.snapshot_task_service_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_service_name text;
  v_schedule_id uuid;
begin
  if tg_op = 'UPDATE' then
    if new.service_id is not distinct from old.service_id then
      new.service_name_snapshot := old.service_name_snapshot;
      return new;
    end if;
  end if;

  if new.service_id is null then
    new.service_name_snapshot := null;
    return new;
  end if;

  v_schedule_id := new.schedule_id;
  if v_schedule_id is null and new.is_scheduled then
    select schedule.id into v_schedule_id
    from public.task_schedules schedule
    where schedule.task_id = new.id
    limit 1;
  end if;
  if v_schedule_id is not null then
    select schedule.task_payload->>'service_name_snapshot'
      into v_service_name
    from public.task_schedules schedule
    where schedule.id = v_schedule_id;
  end if;

  if v_service_name is null and new.task_group_id is not null and coalesce(new.assignee_sequence, 1) > 1 then
    select task.service_name_snapshot into v_service_name
    from public.tasks task
    where task.task_group_id = new.task_group_id
      and task.assignee_sequence = 1
    limit 1;
  end if;

  if v_service_name is null then
    select service.name into v_service_name
    from public.services service
    where service.id = new.service_id;
  end if;

  new.service_name_snapshot := v_service_name;
  return new;
end
$$;

drop trigger if exists tasks_snapshot_service_name_insert on public.tasks;
create trigger tasks_snapshot_service_name_insert
  before insert on public.tasks
  for each row execute function public.snapshot_task_service_name();

drop trigger if exists tasks_snapshot_service_name_update on public.tasks;
create trigger tasks_snapshot_service_name_update
  before update of service_id, service_name_snapshot on public.tasks
  for each row execute function public.snapshot_task_service_name();

-- Keep the client task-detail RPC's response shape, but source its service name
-- from the task snapshot instead of the live Services catalog.
create or replace function public.client_ticket_tasks(
  p_task_id uuid default null,
  p_task_number integer default null
) returns table (
  id uuid, task_number bigint, title text, description text, status public.task_status,
  priority public.task_priority, is_urgent boolean, source public.task_source,
  due_date date, due_at timestamptz, assignee_id uuid, assigned_by uuid,
  client jsonb, platform jsonb, department jsonb, service jsonb,
  created_at timestamptz, ticket_id uuid, ticket jsonb,
  visibility text, is_scheduled boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth_role() is distinct from 'client' then
    raise exception 'This view is only available to client accounts';
  end if;

  return query
  select t.id, t.task_number, t.title, t.description, t.status, t.priority, t.is_urgent,
         t.source, t.due_date, t.due_at, t.assignee_id, t.assigned_by,
         jsonb_build_object('company_name', c.company_name),
         case when p.id is null then null else jsonb_build_object('name', p.name) end,
         case when d.id is null then null else jsonb_build_object('name', d.name) end,
         case when t.service_name_snapshot is null then null
              else jsonb_build_object('name', t.service_name_snapshot) end,
         t.created_at, t.ticket_id,
         case when k.id is null then null else jsonb_build_object('id', k.id, 'ticket_number', k.ticket_number, 'subject', k.subject) end,
         t.visibility, t.is_scheduled
    from public.tasks t
    join public.clients c on c.id = t.client_id
    left join public.platforms p on p.id = t.platform_id
    left join public.departments d on d.id = t.department_id
    left join public.tickets k on k.id = t.ticket_id
   where t.visibility = 'public'
     and t.client_id = my_client_id()
     and (t.ticket_id is null or can_see_ticket(t.ticket_id))
     and (p_task_id is null or t.id = p_task_id)
     and (p_task_number is null or t.task_number = p_task_number)
   order by t.created_at desc;
end
$$;

revoke execute on function public.client_ticket_tasks(uuid, integer) from anon, public;
grant execute on function public.client_ticket_tasks(uuid, integer) to authenticated;

notify pgrst, 'reload schema';
commit;
