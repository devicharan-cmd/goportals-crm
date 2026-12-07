-- Staff ticket filter choices follow ticket visibility, including employees.
-- Apply after 256_client_ticket_hierarchy_access.sql.
begin;

create index if not exists tickets_client_status_created_id_page_idx
  on public.tickets (client_id, status, created_at desc, id asc);

create or replace function public.staff_ticket_filter_options()
returns table (client_id uuid, client_name text, poc_id uuid, poc_name text)
language sql stable security definer set search_path = public as $$
  select client.id, client.company_name::text, poc.profile_id, profile.full_name::text
  from public.clients client
  left join public.client_pocs poc on poc.client_id = client.id
  left join public.profiles profile on profile.id = poc.profile_id
  where public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
    and exists (
      select 1 from public.tickets ticket
      where ticket.client_id = client.id and public.can_see_ticket(ticket.id)
    )
  order by client.company_name, client.id, profile.full_name, poc.profile_id
$$;

revoke all on function public.staff_ticket_filter_options() from public, anon;
grant execute on function public.staff_ticket_filter_options() to authenticated;

create or replace function public.staff_ticket_poc_client_ids(p_poc_id uuid)
returns table (client_id uuid)
language sql stable security definer set search_path = public as $$
  select poc.client_id
  from public.client_pocs poc
  where poc.profile_id = p_poc_id
    and public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
    and exists (
      select 1 from public.tickets ticket
      where ticket.client_id = poc.client_id and public.can_see_ticket(ticket.id)
    )
$$;

revoke all on function public.staff_ticket_poc_client_ids(uuid) from public, anon;
grant execute on function public.staff_ticket_poc_client_ids(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
