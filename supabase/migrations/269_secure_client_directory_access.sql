-- Keep the Clients tab limited to direct handling-team / POC assignments for
-- staff, while leaving can_see_client() and task-related access unchanged.
-- Phone numbers are exposed by the read-only directory view and page RPC only
-- to Super Admins, Managers, the assigned POC, or the client account owner.
begin;

create or replace view public.client_directory_records
with (security_barrier = true) as
select
  client.id,
  client.company_name,
  client.gstin,
  client.contact_name,
  client.contact_email,
  case
    when public.auth_role() in ('super_admin', 'manager')
      or client.owner_id = auth.uid()
      or exists (
        select 1 from public.client_pocs poc
        where poc.client_id = client.id and poc.profile_id = auth.uid()
      )
    then client.contact_phone
    else null
  end as contact_phone,
  client.timezone,
  client.whatsapp_group_link,
  client.company_profile_image_path,
  client.owner_id,
  client.status,
  client.signup_source,
  client.approved_by,
  client.approved_at,
  client.created_by,
  client.created_at,
  client.updated_at,
  client.address_line,
  client.city,
  client.state,
  client.postal_code,
  client.country,
  client.latitude,
  client.longitude,
  client.place_id,
  client.address_source
from public.clients client
where public.auth_role() in ('super_admin', 'manager') or client.owner_id = auth.uid();

revoke all on public.client_directory_records from public, anon;
grant select on public.client_directory_records to authenticated;

-- Column grants prevent authenticated users from bypassing the phone-aware
-- view/RPC with a direct PostgREST select of clients.contact_phone. Writes and
-- all non-phone client reads keep their existing RLS policies.
revoke select on public.clients from public, anon, authenticated;
revoke select (contact_phone) on public.clients from public, anon, authenticated;
grant select (
  id, company_name, gstin, contact_name, contact_email, timezone,
  whatsapp_group_link, company_profile_image_path, owner_id, status,
  signup_source, approved_by, approved_at, created_by, created_at, updated_at,
  address_line, city, state, postal_code, country, latitude, longitude,
  place_id, address_source
) on public.clients to authenticated;

create or replace function public.staff_client_directory_page(
  p_search text default null,
  p_status text default null,
  p_offset integer default 0,
  p_limit integer default 24,
  p_poc_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_role public.app_role := public.auth_role();
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 100);
  v_search text := nullif(btrim(regexp_replace(coalesce(p_search, ''), '[%_,()]', ' ', 'g')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_result jsonb;
begin
  if auth.uid() is null or v_role not in ('super_admin', 'manager', 'team_lead', 'employee') then
    raise exception 'Not authorized to read the staff client directory' using errcode = '42501';
  end if;
  if v_offset > 1000000 then
    raise exception 'Client directory offset is out of range' using errcode = '22023';
  end if;
  if v_status is not null and v_status not in ('active', 'pending', 'suspended', 'rejected') then
    raise exception 'Invalid client status filter' using errcode = '22023';
  end if;
  if p_poc_id is not null and v_role not in ('super_admin', 'manager') then
    p_poc_id := null;
  end if;

  with filtered as materialized (
    select client.*
    from public.clients client
    where
      (v_role in ('super_admin', 'manager') or
        exists (
          select 1 from public.client_handling_team team
          where team.client_id = client.id and team.profile_id = auth.uid()
        ) or exists (
          select 1 from public.client_pocs poc
          where poc.client_id = client.id and poc.profile_id = auth.uid()
        ))
      and (v_status is null or client.status::text = v_status)
      and (v_search is null or client.company_name ilike '%' || v_search || '%')
      and (p_poc_id is null or exists (
        select 1 from public.client_pocs filter_poc
        where filter_poc.client_id = client.id and filter_poc.profile_id = p_poc_id
      ))
    order by client.company_name, client.id
    offset v_offset limit v_limit + 1
  ),
  page as (
    select * from filtered order by company_name, id limit v_limit
  ),
  client_rows as (
    select jsonb_agg(
      jsonb_build_object(
        'id', page.id,
        'company_name', page.company_name,
        'gstin', page.gstin,
        'contact_name', page.contact_name,
        'contact_email', page.contact_email,
        'contact_phone', case
          when v_role in ('super_admin', 'manager') or exists (
            select 1 from public.client_pocs phone_poc
            where phone_poc.client_id = page.id and phone_poc.profile_id = auth.uid()
          ) then page.contact_phone
          else null
        end,
        'company_profile_image_path', page.company_profile_image_path,
        'owner_id', page.owner_id,
        'status', page.status,
        'signup_source', page.signup_source,
        'approved_by', page.approved_by,
        'approved_at', page.approved_at,
        'created_at', page.created_at,
        'updated_at', page.updated_at,
        'address_line', page.address_line,
        'city', page.city,
        'state', page.state,
        'postal_code', page.postal_code,
        'country', page.country,
        'client_handling_team', case when v_role in ('super_admin', 'manager') then coalesce((
            select jsonb_agg(jsonb_build_object(
              'profile_id', team.profile_id,
              'full_name', profile.full_name,
              'email', profile.email,
              'avatar_url', profile.avatar_url
            ) order by profile.full_name, team.profile_id)
            from public.client_handling_team team
            left join public.profiles profile on profile.id = team.profile_id
            where team.client_id = page.id
          ), '[]'::jsonb) else '[]'::jsonb end
      ) order by page.company_name, page.id
    ) as items
    from page
  ),
  poc_options as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', assigned.profile_id,
      'name', coalesce(nullif(profile.full_name, ''), profile.email, 'Unknown POC')
    ) order by coalesce(nullif(profile.full_name, ''), profile.email), assigned.profile_id), '[]'::jsonb) as items
    from (
      select distinct poc.profile_id from public.client_pocs poc
    ) assigned
    join public.profiles profile on profile.id = assigned.profile_id
    where v_role in ('super_admin', 'manager')
  )
  select jsonb_build_object(
    'clients', coalesce(client_rows.items, '[]'::jsonb),
    'poc_options', poc_options.items,
    'has_more', (select count(*) > v_limit from filtered),
    'next_offset', case when (select count(*) > v_limit from filtered)
      then v_offset + v_limit else null end
  ) into v_result
  from client_rows cross join poc_options;

  return v_result;
end;
$$;

revoke all on function public.staff_client_directory_page(text, text, integer, integer, uuid) from public, anon;
grant execute on function public.staff_client_directory_page(text, text, integer, integer, uuid) to authenticated;

commit;
