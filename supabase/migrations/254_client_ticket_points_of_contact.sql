-- Show only the contacts selected for the authenticated client's company on
-- client ticket details. Keep the staff handling team out of this client view.
create or replace function public.client_ticket_points_of_contact(p_ticket_id uuid)
returns table (
  id uuid,
  full_name text,
  avatar_url text,
  role public.app_role,
  job_title text,
  email text,
  phone text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_client_id uuid;
begin
  if auth.uid() is null or auth_role()::text <> 'client' then
    raise exception 'Only clients can view ticket points of contact';
  end if;

  select t.client_id
    into v_client_id
    from public.tickets t
   where t.id = p_ticket_id;

  if v_client_id is null or v_client_id is distinct from my_client_id() then
    raise exception 'Ticket not found';
  end if;

  return query
  select p.id,
         p.full_name,
         p.avatar_url,
         p.role,
         p.job_title,
         p.email,
         p.phone
    from public.client_pocs cp
    join public.profiles p on p.id = cp.profile_id
   where cp.client_id = v_client_id
     and p.role <> 'client'
     and p.status = 'active'
   order by cp.created_at, p.full_name;
end;
$$;

revoke all on function public.client_ticket_points_of_contact(uuid) from public, anon;
grant execute on function public.client_ticket_points_of_contact(uuid) to authenticated;

notify pgrst, 'reload schema';
