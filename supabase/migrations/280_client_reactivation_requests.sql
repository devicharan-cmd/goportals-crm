-- Let suspended client owners request reactivation without restoring portal access.
begin;

create table public.client_reactivation_requests (
  client_id uuid primary key references public.clients(id) on delete cascade,
  requested_at timestamptz not null default now()
);

alter table public.client_reactivation_requests enable row level security;

revoke all on public.client_reactivation_requests from public, anon, authenticated;
grant select on public.client_reactivation_requests to authenticated;

create policy client_reactivation_requests_select on public.client_reactivation_requests
  for select to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or exists (
      select 1
      from public.clients client
      where client.id = client_id
        and client.owner_id = auth.uid()
    )
  );

create or replace function public.request_client_reactivation()
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client_id uuid;
  v_client_status public.account_status;
  v_profile_role public.app_role;
  v_profile_status public.account_status;
  v_requested_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Sign in to request account reactivation';
  end if;

  select client.id, client.status, profile.role, profile.status
    into v_client_id, v_client_status, v_profile_role, v_profile_status
    from public.clients client
    join public.profiles profile on profile.id = client.owner_id
   where client.owner_id = auth.uid()
   for update of client;

  if not found
     or v_profile_role <> 'client'
     or v_profile_status <> 'suspended'
     or v_client_status <> 'suspended' then
    raise exception 'Only suspended client accounts can request reactivation';
  end if;

  insert into public.client_reactivation_requests (client_id)
  values (v_client_id)
  on conflict (client_id) do nothing;

  select request.requested_at
    into v_requested_at
    from public.client_reactivation_requests request
   where request.client_id = v_client_id;

  return v_requested_at;
end;
$$;

create or replace function public.client_reactivation_access_status()
returns public.account_status
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_status public.account_status;
begin
  if auth.uid() is null then
    raise exception 'Sign in to check account status';
  end if;

  select profile.status
    into v_status
    from public.profiles profile
   where profile.id = auth.uid()
     and profile.role = 'client';

  if not found then
    raise exception 'Client profile not found';
  end if;

  return v_status;
end;
$$;

create or replace function public.clear_client_reactivation_request_on_activation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status = 'suspended' and new.status = 'active' then
    delete from public.client_reactivation_requests
    where client_id = new.id;
  end if;

  return new;
end;
$$;

create trigger clients_clear_reactivation_request_on_activation
  after update of status on public.clients
  for each row
  when (old.status = 'suspended' and new.status = 'active')
  execute function public.clear_client_reactivation_request_on_activation();

revoke all on function public.request_client_reactivation() from public, anon;
grant execute on function public.request_client_reactivation() to authenticated;

revoke all on function public.client_reactivation_access_status() from public, anon;
grant execute on function public.client_reactivation_access_status() to authenticated;

revoke all on function public.clear_client_reactivation_request_on_activation() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
