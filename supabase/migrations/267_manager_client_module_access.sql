-- Give Managers the same client-module operations as Super Admins while
-- retaining scoped Team Lead writes, client self-service, and protected
-- client status/ownership changes through the dedicated RPCs.
begin;

drop policy if exists clients_insert on public.clients;
create policy clients_insert on public.clients
  for insert to authenticated
  with check (public.auth_role() in ('super_admin', 'manager'));

drop policy if exists clients_update on public.clients;
create policy clients_update on public.clients
  for update to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or public.manager_covers_client(id)
    or (public.auth_role() = 'client' and owner_id = auth.uid())
  )
  with check (true);

drop policy if exists client_internal_update on public.client_internal;
create policy client_internal_update on public.client_internal
  for update to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or public.manager_covers_client(client_id)
  )
  with check (
    public.auth_role() in ('super_admin', 'manager')
    or public.manager_covers_client(client_id)
  );

drop policy if exists client_services_write on public.client_services;
create policy client_services_write on public.client_services
  for all to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or public.manager_covers_client(client_id)
  )
  with check (
    public.auth_role() in ('super_admin', 'manager')
    or public.manager_covers_client(client_id)
  );

drop policy if exists ecommerce_accounts_write on public.ecommerce_accounts;
create policy ecommerce_accounts_write on public.ecommerce_accounts
  for all to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or public.manager_covers_client(client_id)
  )
  with check (
    public.auth_role() in ('super_admin', 'manager')
    or public.manager_covers_client(client_id)
  );

drop policy if exists clients_delete on public.clients;
create policy clients_delete on public.clients
  for delete to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    and owner_id is null
  );

create or replace function public.approve_client(p_client_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_current_status account_status;
  v_status account_status := case when p_approve then 'active' else 'rejected' end;
begin
  if auth_role() not in ('super_admin', 'manager') then
    raise exception 'Only Super Admins and Managers can approve or reject a client';
  end if;

  select owner_id, status into v_owner, v_current_status
  from public.clients where id = p_client_id for update;
  if not found then
    raise exception 'Client not found';
  end if;
  if v_current_status <> 'pending' then
    raise exception 'Only a pending client can be approved or rejected';
  end if;
  if p_approve and not exists (
    select 1 from public.agreement_acceptances where client_id = p_client_id
  ) then
    raise exception 'This client has not accepted the agreement yet';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
  update public.clients
  set status = v_status, approved_by = auth.uid(), approved_at = now()
  where id = p_client_id;
  if v_owner is not null then
    update public.profiles set status = v_status where id = v_owner;
  end if;
end $$;

create or replace function public.set_client_status(p_client_id uuid, p_status account_status)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_current_status account_status;
begin
  if auth_role() not in ('super_admin', 'manager') then
    raise exception 'Only Super Admins and Managers can change a client account status';
  end if;

  select owner_id, status into v_owner, v_current_status
  from public.clients where id = p_client_id for update;
  if not found then
    raise exception 'Client not found';
  end if;
  if p_status = 'rejected'
     or (v_current_status = 'pending' and p_status <> 'pending')
     or (v_current_status = 'rejected' and p_status not in ('rejected', 'pending')) then
    raise exception 'Use client approval for pending accounts; return a rejected client to Pending before another review';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
  update public.clients set status = p_status where id = p_client_id;
  if v_owner is not null then
    update public.profiles set status = p_status where id = v_owner;
  end if;
end $$;

revoke execute on function public.approve_client(uuid, boolean) from anon, public;
revoke execute on function public.set_client_status(uuid, account_status) from anon, public;
grant execute on function public.approve_client(uuid, boolean) to authenticated;
grant execute on function public.set_client_status(uuid, account_status) to authenticated;

commit;
