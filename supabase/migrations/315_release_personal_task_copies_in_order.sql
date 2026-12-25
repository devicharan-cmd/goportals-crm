-- Personal queues expose a copy only after all earlier copies have finished.
-- Oversight and workflow history remain available under the existing read policies.
begin;

create or replace function public.task_workflow_released(p_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select t.task_group_id is null or not exists (
      select 1 from public.tasks previous
      where previous.task_group_id = t.task_group_id
        and previous.assignee_sequence < t.assignee_sequence
        and previous.status not in ('completed', 'cancelled')
    ) from public.tasks t where t.id = p_task_id
  ), false)
$$;

-- PostgREST computed field for the direct list query and deployment fallbacks.
create or replace function public.task_released(t public.tasks)
returns boolean language sql stable set search_path = public as $$
  select public.task_workflow_released(t.id)
$$;
revoke all on function public.task_workflow_released(uuid), public.task_released(public.tasks) from public, anon;
grant execute on function public.task_workflow_released(uuid), public.task_released(public.tasks) to authenticated;

-- Update the personal-scope predicates in the existing paginated RPCs. Keep
-- their signatures, permissions, ordering and all other scopes intact.
do $$
declare
  f record;
  definition text;
  updated text;
  changed integer := 0;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'staff_task_list_page', 'staff_task_board_status_counts',
      'staff_task_board_initial_pages', 'staff_task_board_initial_pages_scoped'
    )
  loop
    definition := pg_get_functiondef(f.oid);
    updated := replace(definition,
      'p_scope = ''mine'' and p_task_number is null then task.assignee_id = auth.uid()',
      'p_scope = ''mine'' and p_task_number is null then task.assignee_id = auth.uid() and public.task_workflow_released(task.id)');
    updated := replace(updated,
      'p_scope = ''mine'' and task.assignee_id = (select auth.uid())',
      'p_scope = ''mine'' and task.assignee_id = (select auth.uid()) and public.task_workflow_released(task.id)');
    updated := replace(updated,
      'p_scope = ''mine'' and p_task_number is null and task.assignee_id = auth.uid()',
      'p_scope = ''mine'' and p_task_number is null and task.assignee_id = auth.uid() and public.task_workflow_released(task.id)');
    if updated <> definition then
      execute updated;
      changed := changed + 1;
    end if;
  end loop;
  if changed < 4 then raise exception 'Task scope functions differ from the expected definitions'; end if;
end;
$$;

create or replace function public.staff_task_scope_counts()
returns table (mine_active_count bigint, assigned_by_me_count bigint, all_visible_count bigint)
language sql stable set search_path = public as $$
  select
    (select count(*) from public.tasks t where t.assignee_id = auth.uid()
      and t.status not in ('completed', 'cancelled') and public.task_workflow_released(t.id)),
    (select count(*) from public.tasks t where t.assigned_by = auth.uid()),
    (select count(*) from public.tasks);
$$;

create or replace function public.guard_task_workflow_release()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.task_group_id is not null
     and current_setting('app.bypass_guard', true) is distinct from 'on'
     and not public.task_workflow_released(old.id) then
    raise exception 'The previous assignee must complete the task first';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_task_workflow_release on public.tasks;
create trigger guard_task_workflow_release before update of status on public.tasks
for each row execute function public.guard_task_workflow_release();

notify pgrst, 'reload schema';
commit;
