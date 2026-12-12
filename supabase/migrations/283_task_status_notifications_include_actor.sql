-- Include the person who changed task status in the notification title.
-- Recipient conditions and all other task-notification behavior remain unchanged.
create or replace function public.notify_task_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_actor_name text;
begin
  select nullif(trim(p.full_name), '')
    into v_actor_name
  from public.profiles p
  where p.id = v_uid;

  v_actor_name := coalesce(v_actor_name, 'A team member');

  if tg_op = 'INSERT' and new.source = 'client' then
    insert into public.notifications (recipient_id, type, title, body, task_id, client_id)
    select p.id, 'client_task',
           'GP-' || new.task_number || ': New request from ' || (select company_name from public.clients where id = new.client_id),
           new.title, new.id, new.client_id
    from public.profiles p
    where p.status = 'active'
      and (p.role in ('super_admin', 'admin')
           or (p.role = 'team_lead' and new.department_id is not null
               and exists (select 1 from public.department_members dm
                           where dm.profile_id = p.id and dm.department_id = new.department_id
                             and dm.is_lead)));
  end if;

  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and not (tg_op = 'INSERT' and coalesce(new.is_scheduled, false))
     and (new.task_group_id is null or new.assignee_sequence = 1) then
    insert into public.notifications (recipient_id, type, title, body, task_id, client_id)
    values (new.assignee_id, 'assigned',
            'GP-' || new.task_number || ': Task assigned to you by ' || v_actor_name,
            new.title, new.id, new.client_id);
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status
     and new.created_by is not null and new.created_by is distinct from v_uid then
    insert into public.notifications (recipient_id, type, title, body, task_id, client_id)
    values (new.created_by, 'status_changed',
            'GP-' || new.task_number || ': ' || v_actor_name || ' moved to ' || replace(new.status::text, '_', ' '),
            new.title, new.id, new.client_id);
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status
     and new.assignee_id is not null
     and new.assignee_id is distinct from v_uid
     and new.assignee_id is distinct from new.created_by then
    insert into public.notifications (recipient_id, type, title, body, task_id, client_id)
    values (new.assignee_id, 'status_changed',
            'GP-' || new.task_number || ': ' || v_actor_name || ' moved to ' || replace(new.status::text, '_', ' '),
            new.title, new.id, new.client_id);
  end if;

  return null;
end
$$;
