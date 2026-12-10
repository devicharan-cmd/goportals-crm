-- Expose only the POC identity fields displayed in the client ticket portal.
begin;

create or replace function public.client_ticket_public_points_of_contact(p_ticket_id uuid)
returns table (
  id uuid,
  full_name text,
  avatar_url text,
  job_title text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_client_id uuid;
begin
  if auth.uid() is null or public.auth_role()::text <> 'client' then
    raise exception 'Only clients can view ticket points of contact';
  end if;

  select ticket.client_id
    into v_client_id
    from public.tickets ticket
   where ticket.id = p_ticket_id;

  if v_client_id is null or v_client_id is distinct from public.my_client_id() then
    raise exception 'Ticket not found';
  end if;

  return query
  select profile.id, profile.full_name, profile.avatar_url, profile.job_title
    from public.client_pocs poc
    join public.profiles profile on profile.id = poc.profile_id
   where poc.client_id = v_client_id
     and profile.role <> 'client'
     and profile.status = 'active'
   order by poc.created_at, profile.full_name;
end;
$$;

revoke all on function public.client_ticket_public_points_of_contact(uuid) from public, anon;
grant execute on function public.client_ticket_public_points_of_contact(uuid) to authenticated;

-- Retire the broader client RPCs so portal users cannot fetch contact details
-- or handling-team member information outside the rendered page.
revoke all on function public.client_ticket_points_of_contact(uuid) from public, anon, authenticated;
revoke all on function public.client_ticket_handling_team(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
