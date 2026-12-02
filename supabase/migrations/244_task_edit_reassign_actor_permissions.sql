-- Limit task edit/reassignment authority to eligible staff who are either the
-- current assignee or the original task creator. Visibility is unchanged.
begin;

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

  if v_role in ('super_admin', 'manager', 'team_lead')
     and (old.assignee_id = v_uid or old.created_by = v_uid) then
    return new;
  end if;

  if not only_changed(to_jsonb(old), to_jsonb(new), array['status', 'updated_at']) then
    raise exception 'Only the current assignee or original task creator with an eligible role can edit this task';
  end if;

  return new;
end
$$;

commit;
