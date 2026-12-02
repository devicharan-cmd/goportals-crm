-- Status changes belong to the current assignee and the original task creator.
-- Assignment visibility and reassignment permissions remain unchanged.
begin;

create or replace function public.guard_task_status_assignee() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null
     or current_setting('app.bypass_guard', true) = 'on'
     or auth_role() = 'client' then
    return new;
  end if;

  if auth.uid() is distinct from old.assignee_id
     and auth.uid() is distinct from old.created_by then
    raise exception 'Only the current assignee or task creator can change its status';
  end if;

  return new;
end
$$;

notify pgrst, 'reload schema';

commit;
