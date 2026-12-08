-- Record multi-assignee handoffs as their own events, with the receiving
-- assignee as the subject and the completing assignee stored as old_value.
begin;

-- Backfill handoffs that can be identified from the old status log. The old
-- Waiting -> Todo marker is explicit evidence; other Todo transitions count
-- only when the previous assignee completed the task in the same transaction.
-- Use one activity scan for both cases; existing task/timestamp indexes support
-- the correlated completion lookup and duplicate check.
insert into public.task_activity (
  task_id, actor_id, action, old_value, new_value, is_client_visible, created_at
)
select next_task.id,
       next_task.assignee_id,
       'workflow_activated',
       previous_task.assignee_id::text,
       'todo',
       false,
       activation.created_at
  from public.task_activity activation
  join public.tasks next_task on next_task.id = activation.task_id
  join public.tasks previous_task
    on previous_task.task_group_id = next_task.task_group_id
   and previous_task.assignee_sequence = next_task.assignee_sequence - 1
 where activation.action = 'status_changed'
   and activation.new_value = 'todo'
   and next_task.task_group_id is not null
   and next_task.assignee_sequence > 1
   and (
     activation.old_value = 'waiting'
     or exists (
       select 1
         from public.task_activity completion
        where completion.task_id = previous_task.id
          and completion.action = 'status_changed'
          and completion.new_value = 'completed'
          and completion.created_at = activation.created_at
     )
   )
   and not exists (
     select 1
       from public.task_activity existing
      where existing.task_id = next_task.id
        and existing.action = 'workflow_activated'
        and existing.created_at = activation.created_at
   );

create or replace function public.sync_multi_assignee_task_completion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next uuid;
  v_next_assignee uuid;
  v_next_number bigint;
  v_next_title text;
  v_next_client uuid;
  v_next_status public.task_status;
begin
  if new.task_group_id is null or new.status is not distinct from old.status or new.status <> 'completed' then
    return new;
  end if;

  select id, assignee_id, task_number, title, client_id, status
    into v_next, v_next_assignee, v_next_number, v_next_title, v_next_client, v_next_status
  from public.tasks
  where task_group_id = new.task_group_id and assignee_sequence > new.assignee_sequence
  order by assignee_sequence limit 1;

  if v_next is not null then
    if v_next_status is distinct from 'todo' then
      perform set_config('app.bypass_guard', 'on', true);
      update public.tasks set status = 'todo', updated_at = now() where id = v_next;
      perform set_config('app.bypass_guard', 'off', true);
    end if;

    insert into public.task_activity (
      task_id, actor_id, action, old_value, new_value, is_client_visible
    ) values (
      v_next, v_next_assignee, 'workflow_activated', new.assignee_id::text, 'todo', false
    );

    if v_next_assignee is not null and v_next_assignee is distinct from auth.uid() then
      insert into public.notifications (recipient_id, type, title, body, task_id, client_id)
      values (v_next_assignee, 'assigned',
        'GP-' || v_next_number || ': Task assigned to you', v_next_title, v_next, v_next_client);
    end if;
  end if;
  return new;
end
$$;

-- Preserve the actual prior status in the change-request activity record.
create or replace function public.request_multi_assignee_task_changes(
  p_task_id uuid,
  p_feedback text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_task public.tasks%rowtype;
  v_previous public.tasks%rowtype;
  v_name text;
begin
  if v_uid is null or auth_role() = 'client' then
    raise exception 'Only staff can request internal task changes';
  end if;
  select * into v_task from public.tasks
  where id = p_task_id and task_group_id is not null and assignee_id = v_uid;
  if v_task.id is null or not public.task_workflow_visible(v_task.id) then
    raise exception 'You can only request changes on your active workflow task';
  end if;
  select * into v_previous from public.tasks
  where task_group_id = v_task.task_group_id
    and assignee_sequence = v_task.assignee_sequence - 1;
  if v_previous.id is null then raise exception 'The first assignee cannot request changes backward'; end if;

  select coalesce(nullif(full_name, ''), email) into v_name
  from public.profiles where id = v_uid;
  perform set_config('app.bypass_guard', 'on', true);
  update public.tasks set status = 'changes_requested', updated_at = now() where id = v_previous.id;
  insert into public.task_activity (task_id, actor_id, action, old_value, new_value, is_client_visible)
  values (v_previous.id, v_uid, 'internal_change_requested', v_previous.status::text,
          jsonb_build_object('requester_task_id', v_task.id, 'requester_id', v_uid,
            'previous_assignee_id', v_previous.assignee_id)::text, false);
  if v_previous.assignee_id is not null and v_previous.assignee_id is distinct from v_uid then
    insert into public.notifications (recipient_id, type, title, body, task_id, client_id)
    values (v_previous.assignee_id, 'task_change_requested',
      'GP-' || v_previous.task_number || ': Changes requested by ' || coalesce(v_name, 'a team member'),
      coalesce(nullif(trim(p_feedback), ''), 'The next assignee requested changes and returned this task to you.'),
      v_previous.id, v_previous.client_id);
  end if;
  perform set_config('app.bypass_guard', 'off', true);
exception when others then
  perform set_config('app.bypass_guard', 'off', true);
  raise;
end
$$;

notify pgrst, 'reload schema';
commit;
