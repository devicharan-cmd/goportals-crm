-- Task status changes are restricted to the current assignee.
-- Task creator edit/reassign/delete permissions are independent of status control.
-- Internal service operations and client-owned status workflows retain their existing paths.
begin;

create or replace function public.guard_task_status_assignee() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null
     or current_setting('app.bypass_guard', true) = 'on'
     or auth_role() = 'client' then
    return new;
  end if;

  if new.status is distinct from old.status
     and auth.uid() is distinct from old.assignee_id then
    raise exception 'Only the current assignee can change this task status';
  end if;

  return new;
end
$$;

notify pgrst, 'reload schema';

commit;
