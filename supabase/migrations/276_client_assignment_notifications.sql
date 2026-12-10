-- Notify staff immediately when they are added as a client POC or handling-team member.
-- Notification inserts share the assignment transaction and are published through
-- the existing notifications Supabase Realtime subscription.
create or replace function public.notify_client_staff_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_name text;
  v_department_name text;
begin
  select company_name
    into v_company_name
    from public.clients
   where id = new.client_id;

  if tg_table_name = 'client_handling_team' then
    select name
      into v_department_name
      from public.departments
     where id = new.department_id;

    insert into public.notifications (recipient_id, type, title, body, client_id)
    select new.profile_id,
           'client_handling_team_assigned',
           'Added to a client handling team',
           format('You now handle %s%s.',
             coalesce(v_company_name, 'a client'),
             case when v_department_name is null then '' else ' for ' || v_department_name end),
           new.client_id
      from public.profiles p
     where p.id = new.profile_id
       and p.status = 'active';
  else
    insert into public.notifications (recipient_id, type, title, body, client_id)
    select new.profile_id,
           'client_poc_assigned',
           'Selected as a client point of contact',
           format('You are now a point of contact for %s.', coalesce(v_company_name, 'a client')),
           new.client_id
      from public.profiles p
     where p.id = new.profile_id
       and p.status = 'active';
  end if;

  return new;
end;
$$;

revoke all on function public.notify_client_staff_assignment() from public, anon, authenticated;

drop trigger if exists notify_client_poc_assignment on public.client_pocs;
create trigger notify_client_poc_assignment
  after insert on public.client_pocs
  for each row execute function public.notify_client_staff_assignment();

drop trigger if exists notify_client_handling_team_assignment on public.client_handling_team;
create trigger notify_client_handling_team_assignment
  after insert on public.client_handling_team
  for each row execute function public.notify_client_staff_assignment();
