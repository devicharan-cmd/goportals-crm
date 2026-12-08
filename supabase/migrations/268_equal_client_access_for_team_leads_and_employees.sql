-- Give Team Leads and Employees the same least-privilege Clients module access.
-- They can read only clients permitted by the existing staff visibility rules,
-- and cannot manage client records or commercial/account data.
begin;

-- Team Leads previously bypassed the staff visibility scope. Use the exact
-- existing Employee rules for both roles (handling/POC reporting chain and
-- task visibility) so the Clients list, detail page, and related reads agree.
create or replace function public.client_module_staff_accessible_clients()
returns table (client_id uuid)
language sql stable security definer set search_path = public as $$
  with recursive reports(profile_id) as (
    select auth.uid() where public.auth_role() in ('team_lead', 'employee')
    union
    select profile.id
    from public.profiles profile
    join reports parent on profile.reporting_to = parent.profile_id
  )
  select team.client_id
  from public.client_handling_team team
  join reports on reports.profile_id = team.profile_id
  union
  select poc.client_id
  from public.client_pocs poc
  join reports on reports.profile_id = poc.profile_id
$$;

revoke all on function public.client_module_staff_accessible_clients() from public, anon;
grant execute on function public.client_module_staff_accessible_clients() to authenticated;

create or replace function public.can_see_client(p_client_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case public.auth_role()
    when 'super_admin' then true
    when 'manager' then true
    when 'team_lead' then p_client_id in (select client_id from public.client_module_staff_accessible_clients())
      or exists (select 1 from public.tasks task where task.client_id = p_client_id
        and (task.assignee_id = auth.uid() or task.created_by = auth.uid()
          or (task.assigned_by = auth.uid() and public.can_see_task(task.id))
          or (task.is_urgent and task.status not in ('completed', 'cancelled'))))
    when 'employee' then p_client_id in (select client_id from public.client_module_staff_accessible_clients())
      or exists (select 1 from public.tasks task where task.client_id = p_client_id
        and (task.assignee_id = auth.uid() or task.created_by = auth.uid()
          or (task.assigned_by = auth.uid() and public.can_see_task(task.id))
          or (task.is_urgent and task.status not in ('completed', 'cancelled'))))
    when 'client' then p_client_id = public.my_client_id()
    else false
  end, false)
$$;

drop policy if exists clients_select on public.clients;
create policy clients_select on public.clients for select to authenticated
  using (public.can_see_client(id) or owner_id = auth.uid());

-- Make related detail reads follow the same client visibility boundary.
drop policy if exists client_internal_select on public.client_internal;
create policy client_internal_select on public.client_internal for select to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or ((public.auth_role() in ('team_lead', 'employee')) and public.can_see_client(client_id))
  );

drop policy if exists client_services_select on public.client_services;
create policy client_services_select on public.client_services for select to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or ((public.auth_role() in ('team_lead', 'employee')) and public.can_see_client(client_id))
    or client_id = public.my_client_id()
  );

drop policy if exists client_team_select on public.client_handling_team;
drop policy if exists client_handling_team_select on public.client_handling_team;
create policy client_handling_team_select on public.client_handling_team for select to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or ((public.auth_role() in ('team_lead', 'employee')) and public.can_see_client(client_id))
    or profile_id = auth.uid()
  );

drop policy if exists ecommerce_accounts_select on public.ecommerce_accounts;
create policy ecommerce_accounts_select on public.ecommerce_accounts for select to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or ((public.auth_role() in ('team_lead', 'employee')) and public.can_see_client(client_id))
    or client_id = public.my_client_id()
    or exists (
      select 1 from public.tickets ticket
      where ticket.ecommerce_account_id = ecommerce_accounts.id
        and public.can_see_ticket(ticket.id)
    )
  );

drop policy if exists agreement_acceptances_select on public.agreement_acceptances;
create policy agreement_acceptances_select on public.agreement_acceptances for select to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or ((public.auth_role() in ('team_lead', 'employee')) and public.can_see_client(client_id))
    or profile_id = auth.uid()
  );

drop policy if exists client_pocs_select on public.client_pocs;
create policy client_pocs_select on public.client_pocs for select to authenticated
  using (
    (public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
      and public.can_see_client(client_id))
    or client_id = public.my_client_id()
  );

-- Revoke the Team Lead's former scoped write path. Both roles are read-only in
-- the Clients module; client self-service and Manager/Super Admin operations
-- remain governed by their existing policies and database guards.
drop policy if exists clients_update on public.clients;
create policy clients_update on public.clients for update to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or (public.auth_role() = 'client' and owner_id = auth.uid())
  )
  with check (true);

drop policy if exists client_internal_update on public.client_internal;
create policy client_internal_update on public.client_internal for update to authenticated
  using (public.auth_role() in ('super_admin', 'manager'))
  with check (public.auth_role() in ('super_admin', 'manager'));

drop policy if exists client_services_write on public.client_services;
create policy client_services_write on public.client_services for all to authenticated
  using (public.auth_role() in ('super_admin', 'manager'))
  with check (public.auth_role() in ('super_admin', 'manager'));

drop policy if exists ecommerce_accounts_write on public.ecommerce_accounts;
create policy ecommerce_accounts_write on public.ecommerce_accounts for all to authenticated
  using (public.auth_role() in ('super_admin', 'manager'))
  with check (public.auth_role() in ('super_admin', 'manager'));

drop policy if exists client_handling_team_write on public.client_handling_team;
create policy client_handling_team_write on public.client_handling_team for all to authenticated
  using (public.auth_role() in ('super_admin', 'manager'))
  with check (public.auth_role() in ('super_admin', 'manager'));

drop policy if exists client_pocs_write on public.client_pocs;
create policy client_pocs_write on public.client_pocs for all to authenticated
  using (public.auth_role() in ('super_admin', 'manager'))
  with check (public.auth_role() in ('super_admin', 'manager'));

commit;
