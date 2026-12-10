-- Restore full POC details for the ticket's client while limiting handling-team
-- details to the name, avatar, and job title shown in the client portal.
begin;

drop function if exists public.client_ticket_public_points_of_contact(uuid);

revoke all on function public.client_ticket_points_of_contact(uuid) from public, anon;
grant execute on function public.client_ticket_points_of_contact(uuid) to authenticated;

drop function if exists public.client_ticket_handling_team(uuid);

create function public.client_ticket_handling_team(p_ticket_id uuid)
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
    raise exception 'Only clients can view ticket handling contacts';
  end if;

  select ticket.client_id
    into v_client_id
    from public.tickets ticket
   where ticket.id = p_ticket_id;

  if v_client_id is null or v_client_id is distinct from public.my_client_id() then
    raise exception 'Ticket not found';
  end if;

  return query
  select distinct on (profile.id)
         profile.id, profile.full_name, profile.avatar_url, profile.job_title
    from public.client_handling_team team
    join public.profiles profile on profile.id = team.profile_id
   where team.client_id = v_client_id
     and profile.role <> 'client'
     and profile.status = 'active'
   order by profile.id, profile.full_name;
end;
$$;

revoke all on function public.client_ticket_handling_team(uuid) from public, anon;
grant execute on function public.client_ticket_handling_team(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
