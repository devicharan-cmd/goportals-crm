-- Direct client POCs have the same ticket-management access as direct
-- handling-team members. Reporting ancestors retain read access only.
begin;

create or replace function public.can_manage_client_ticket(p_client_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.auth_role() in ('super_admin', 'manager', 'team_lead')
    or (public.auth_role() = 'employee' and (
      exists (
        select 1 from public.client_handling_team team
        where team.client_id = p_client_id and team.profile_id = auth.uid()
      )
      or exists (
        select 1 from public.client_pocs poc
        where poc.client_id = p_client_id and poc.profile_id = auth.uid()
      )
    ))
$$;

notify pgrst, 'reload schema';
commit;
