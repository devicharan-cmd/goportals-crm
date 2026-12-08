-- Keep ticket filter visibility unchanged while avoiding per-ticket visibility
-- checks for staff roles that already have access to every ticket.
begin;

create or replace function public.staff_ticket_filter_options()
returns table (client_id uuid, client_name text, poc_id uuid, poc_name text)
language sql stable security definer set search_path = public as $$
  select client.id, client.company_name::text, poc.profile_id, profile.full_name::text
  from public.clients client
  left join public.client_pocs poc on poc.client_id = client.id
  left join public.profiles profile on profile.id = poc.profile_id
  where case
    when public.auth_role() in ('super_admin', 'manager', 'team_lead') then exists (
      select 1 from public.tickets ticket where ticket.client_id = client.id
    )
    when public.auth_role() = 'employee' then exists (
      select 1 from public.tickets ticket
      where ticket.client_id = client.id and public.can_see_ticket(ticket.id)
    )
    else false
  end
  order by client.company_name, client.id, profile.full_name, poc.profile_id
$$;

revoke all on function public.staff_ticket_filter_options() from public, anon;
grant execute on function public.staff_ticket_filter_options() to authenticated;

notify pgrst, 'reload schema';
commit;
