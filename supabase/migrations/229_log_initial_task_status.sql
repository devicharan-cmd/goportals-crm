-- Record a task's initial status in the same activity timeline as every later
-- status change. This makes the initial Todo entry visible without a second
-- timestamp source.
begin;

insert into public.task_activity (task_id, actor_id, action, old_value, new_value, is_client_visible, created_at)
select task.id, task.created_by, 'status_changed', null, task.status::text, true, task.created_at
from public.tasks task
where not exists (
  select 1
  from public.task_activity activity
  where activity.task_id = task.id
    and activity.action = 'status_changed'
);

create or replace function public.log_task_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into task_activity (task_id, actor_id, action, new_value, is_client_visible)
    values (new.id, v_uid, 'created', new.title, true);
    insert into task_activity (task_id, actor_id, action, old_value, new_value, is_client_visible)
    values (new.id, v_uid, 'status_changed', null, new.status::text, true);
    return null;
  end if;

  if new.status is distinct from old.status then
    insert into task_activity (task_id, actor_id, action, old_value, new_value, is_client_visible)
    values (new.id, v_uid, 'status_changed', old.status::text, new.status::text, true);
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    insert into task_activity (task_id, actor_id, action, old_value, new_value, is_client_visible)
    values (new.id, v_uid, 'assignee_changed', old.assignee_id::text, new.assignee_id::text, true);
  end if;
  if new.due_date is distinct from old.due_date then
    insert into task_activity (task_id, actor_id, action, old_value, new_value, is_client_visible)
    values (new.id, v_uid, 'due_date_changed', old.due_date::text, new.due_date::text, true);
  end if;
  if new.title is distinct from old.title or new.description is distinct from old.description then
    insert into task_activity (task_id, actor_id, action, is_client_visible)
    values (new.id, v_uid, 'edited', true);
  end if;
  if new.priority is distinct from old.priority then
    insert into task_activity (task_id, actor_id, action, old_value, new_value)
    values (new.id, v_uid, 'priority_changed', old.priority::text, new.priority::text);
  end if;
  if new.is_urgent is distinct from old.is_urgent then
    insert into task_activity (task_id, actor_id, action, old_value, new_value)
    values (new.id, v_uid, 'urgent_changed', old.is_urgent::text, new.is_urgent::text);
  end if;
  return null;
end $$;

commit;
