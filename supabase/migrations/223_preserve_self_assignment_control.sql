-- Preserve control of a normal single-assignee task after its creator assigns
-- it to themselves and later reassigns it. The original self-assignment owner
-- keeps full edit and reassignment access regardless of staff role.
begin;

create or replace function public.is_task_self_assignment_controller(
  p_task_id uuid
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(exists (
    select 1
    from public.tasks task
    where task.id = p_task_id
      and task.task_group_id is null
      and not task.is_scheduled
      and task.created_by = auth.uid()
      and (
        (task.assignee_id = auth.uid() and task.assigned_by = auth.uid())
        or exists (
          select 1
          from public.task_activity activity
          where activity.task_id = task.id
            and activity.action = 'assignee_changed'
            and activity.actor_id = auth.uid()
            and activity.old_value = auth.uid()::text
        )
      )
  ), false)
$$;

revoke all on function public.is_task_self_assignment_controller(uuid) from public, anon;
grant execute on function public.is_task_self_assignment_controller(uuid) to authenticated;

create or replace function public.is_former_task_assignee(p_task_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.tasks task
    where task.id = p_task_id
      and not public.is_task_self_assignment_controller(task.id)
      and exists (
        select 1
        from public.task_activity activity
        where activity.task_id = task.id
          and activity.action = 'assignee_changed'
          and activity.old_value = auth.uid()::text
      )
      and auth.uid() is distinct from task.assignee_id
      and auth.uid() is distinct from task.assigned_by
  )
$$;

create or replace function public.guard_assignee_task_edits() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role app_role := auth_role();
begin
  if v_uid is null
     or v_role is null
     or v_role = 'client'
     or current_setting('app.bypass_guard', true) = 'on' then
    return new;
  end if;

  if public.is_former_task_assignee(old.id) then
    raise exception 'Former assignees can view but cannot modify this task';
  end if;

  if public.is_task_self_assignment_controller(old.id)
     or old.assigned_by = v_uid
     or (old.assigned_by is null and old.assignee_id is null and old.created_by = v_uid) then
    return new;
  end if;

  if not only_changed(to_jsonb(old), to_jsonb(new), array['status', 'updated_at']) then
    raise exception 'Only the person who assigned this task can edit it';
  end if;

  return new;
end
$$;

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (
    not public.is_former_task_assignee(id)
    and (
      public.is_task_self_assignment_controller(id)
      or assigned_by = auth.uid()
      or (assigned_by is null and assignee_id is null and created_by = auth.uid())
    )
  );

do $guard$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef(p.oid)
    into v_definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'guard_task_write'
   limit 1;

  if v_definition is null then
    raise exception 'public.guard_task_write was not found';
  end if;

  v_updated := replace(
    v_definition,
    'and not v_self_created_assigned then',
    'and not public.is_task_self_assignment_controller(old.id) then'
  );

  v_updated := replace(
    v_updated,
    $snippet$and not (old.assignee_id = old.created_by
                  and old.assigned_by = old.assignee_id
                  and old.assignee_id = v_uid) then$snippet$,
    $replacement$and not public.is_task_self_assignment_controller(old.id) then$replacement$
  );

  v_updated := replace(
    v_updated,
    $snippet$if new.due_date is distinct from old.due_date then
        raise exception 'Only managers and super admins can change the due date';
      end if;$snippet$,
    $replacement$if new.due_date is distinct from old.due_date
         and not public.is_task_self_assignment_controller(old.id) then
        raise exception 'Only managers and super admins can change the due date';
      end if;$replacement$
  );

  if position('public.is_task_self_assignment_controller(old.id)' in v_updated) = 0 then
    raise exception 'Could not add retained self-assignment control to guard_task_write';
  end if;

  execute v_updated;
end
$guard$;

notify pgrst, 'reload schema';

commit;
