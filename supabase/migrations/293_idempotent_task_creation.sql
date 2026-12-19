-- Store the result of compound task creation in the same transaction.
-- Receipts are accessible only through the guarded function.
begin;
create table public.task_creation_receipts (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  request_body jsonb not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, request_id)
);
alter table public.task_creation_receipts enable row level security;
revoke all on public.task_creation_receipts from public, anon, authenticated;

create function public.create_staff_task_once(
  p_request_id uuid, p_kind text, p_payload jsonb,
  p_assignee_ids uuid[] default '{}', p_task_id uuid default null,
  p_repeat_type text default null, p_interval_days integer default null,
  p_start_date date default null, p_schedule_time time default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_body jsonb := jsonb_build_object(
    'kind', p_kind, 'payload', p_payload, 'assignees', p_assignee_ids,
    'task_id', p_task_id, 'repeat', p_repeat_type, 'interval', p_interval_days,
    'start', p_start_date, 'time', p_schedule_time
  );
  v_receipt public.task_creation_receipts%rowtype;
  v_result jsonb;
  v_schedule uuid;
begin
  if v_uid is null or public.auth_role() is null
    or public.auth_role() not in ('super_admin', 'manager', 'team_lead', 'employee')
    or p_request_id is null then
    raise exception 'Only active staff can create tasks' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_request_id::text, 0));
  select * into v_receipt from public.task_creation_receipts
    where profile_id = v_uid and request_id = p_request_id;
  if found then
    if v_receipt.request_body <> v_body then
      raise exception 'This request was already saved with different details. Check your tasks before creating another.' using errcode = '22023';
    end if;
    if p_kind = 'schedule' and not exists (
      select 1 from public.task_schedules where id = (v_receipt.result->>'schedule_id')::uuid
    ) then
      raise exception 'The previously saved schedule no longer exists' using errcode = '22023';
    end if;
    if p_kind = 'multi' and exists (
      select 1 from jsonb_array_elements_text(v_receipt.result->'task_ids') ids(id)
      where not exists (select 1 from public.tasks t where t.id = ids.id::uuid)
    ) then
      raise exception 'A previously saved task no longer exists' using errcode = '22023';
    end if;
    return v_receipt.result;
  end if;
  if p_kind = 'schedule' and p_task_id is not null then
    v_schedule := public.create_task_schedule(p_task_id, p_payload, p_repeat_type, p_interval_days, p_start_date, p_schedule_time);
    v_result := jsonb_build_object('schedule_id', v_schedule);
  elsif p_kind = 'multi' then
    select jsonb_agg(created.task_id order by created.assignee_sequence) into v_result
      from public.create_task_with_assignees(p_payload, p_assignee_ids) created;
    if v_result is null then raise exception 'No tasks were created'; end if;
    v_result := jsonb_build_object('task_ids', v_result);
  else
    raise exception 'Invalid task creation request' using errcode = '22023';
  end if;
  insert into public.task_creation_receipts(profile_id, request_id, request_body, result)
    values (v_uid, p_request_id, v_body, v_result);
  return v_result;
end
$$;
revoke all on function public.create_staff_task_once(uuid, text, jsonb, uuid[], uuid, text, integer, date, time) from public, anon;
grant execute on function public.create_staff_task_once(uuid, text, jsonb, uuid[], uuid, text, integer, date, time) to authenticated;
notify pgrst, 'reload schema';
commit;
