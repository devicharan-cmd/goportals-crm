-- Ticket visibility is global for Super Admins, Managers, and Team Leads.
-- Employees see a client's tickets only through their own current handling
-- team or POC assignment, not through anyone in their reporting hierarchy.
begin;

create or replace function public.staff_ticket_accessible_clients()
returns table (client_id uuid)
language sql stable security definer set search_path = public as $$
  select team.client_id
  from public.client_handling_team team
  where public.auth_role() = 'employee' and team.profile_id = auth.uid()
  union
  select poc.client_id
  from public.client_pocs poc
  where public.auth_role() = 'employee' and poc.profile_id = auth.uid()
$$;

notify pgrst, 'reload schema';
commit;
