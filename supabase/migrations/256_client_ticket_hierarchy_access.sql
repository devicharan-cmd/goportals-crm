-- Client-raised tickets follow the current handling team and client POCs.
-- Apply after both 254 migrations and 255_schedule_cross_hierarchy_task_assignment.sql.
-- Staff-raised ticket visibility remains under the existing ticket rules.
begin;

-- Reverse the reporting chain once for list/count queries. Membership indexes
-- support the final lookup; the existing reporting_to index supports recursion.
create index if not exists client_pocs_profile_client_idx
  on public.client_pocs (profile_id, client_id);

create or replace function public.staff_ticket_accessible_clients()
returns table (client_id uuid)
language sql stable security definer set search_path = public as $$
  with recursive reports(profile_id) as (
    select auth.uid() where public.auth_role() = 'employee'
    union
    select profile.id
    from public.profiles profile
    join reports manager on profile.reporting_to = manager.profile_id
  )
  select team.client_id from public.client_handling_team team
    join reports on reports.profile_id = team.profile_id
  union
  select poc.client_id from public.client_pocs poc
    join reports on reports.profile_id = poc.profile_id
$$;

revoke all on function public.staff_ticket_accessible_clients() from public, anon;
grant execute on function public.staff_ticket_accessible_clients() to authenticated;

-- Accept row fields so ticket RLS need not fetch the same ticket by id again.
create or replace function public.ticket_row_created_by_client(p_created_by uuid, p_client_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles creator
    where creator.id = p_created_by and creator.role = 'client')
    or exists (select 1 from public.clients client
      where client.id = p_client_id and client.owner_id = p_created_by)
$$;

revoke all on function public.ticket_row_created_by_client(uuid, uuid) from public, anon;
grant execute on function public.ticket_row_created_by_client(uuid, uuid) to authenticated;

create or replace function public.client_ticket_staff_access(p_client_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.auth_role() in ('super_admin', 'manager', 'team_lead')
    or (public.auth_role() = 'employee'
      and p_client_id in (select client_id from public.staff_ticket_accessible_clients()))
$$;
revoke all on function public.client_ticket_staff_access(uuid) from public, anon;
grant execute on function public.client_ticket_staff_access(uuid) to authenticated;

create or replace function public.can_manage_client_ticket(p_client_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.auth_role() in ('super_admin', 'manager', 'team_lead')
    or (public.auth_role() = 'employee' and exists (
      select 1 from public.client_handling_team team
      where team.client_id = p_client_id and team.profile_id = auth.uid()
    ))
$$;
revoke all on function public.can_manage_client_ticket(uuid) from public, anon;
grant execute on function public.can_manage_client_ticket(uuid) to authenticated;

create or replace function public.can_manage_ticket(p_ticket_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when public.ticket_row_created_by_client(ticket.created_by, ticket.client_id)
      then public.can_manage_client_ticket(ticket.client_id)
        or (public.auth_role() = 'client' and ticket.client_id = public.my_client_id())
      else public.ticket_visible(ticket.client_id, ticket.department_id,
        ticket.assignee_id, ticket.created_by, ticket.is_urgent, ticket.status)
        or (public.auth_role() = 'employee' and (
          ticket.assignee_id = auth.uid() or ticket.assigned_by = auth.uid()
          or public.ticket_reassignment_actor(ticket.id, auth.uid())
        ))
    end
    from public.tickets ticket where ticket.id = p_ticket_id
  ), false)
$$;
revoke all on function public.can_manage_ticket(uuid) from public, anon;
grant execute on function public.can_manage_ticket(uuid) to authenticated;

create or replace function public.can_see_ticket(p_ticket_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when public.ticket_row_created_by_client(ticket.created_by, ticket.client_id)
      then (public.auth_role() = 'client' and ticket.client_id = public.my_client_id())
        or public.client_ticket_staff_access(ticket.client_id)
      else public.ticket_visible(ticket.client_id, ticket.department_id,
        ticket.assignee_id, ticket.created_by, ticket.is_urgent, ticket.status)
        or (public.auth_role() = 'employee' and (
          ticket.assignee_id = auth.uid() or ticket.assigned_by = auth.uid()
          or public.ticket_reassignment_actor(ticket.id, auth.uid())
        ))
    end
    from public.tickets ticket where ticket.id = p_ticket_id
  ), false)
$$;

drop policy if exists tickets_select on public.tickets;
create policy tickets_select on public.tickets for select to authenticated using (
  public.auth_role() in ('super_admin', 'manager', 'team_lead')
  or case when public.ticket_row_created_by_client(created_by, client_id)
    then (public.auth_role() = 'client' and client_id = public.my_client_id())
      or client_id in (select client_id from public.staff_ticket_accessible_clients())
    else public.ticket_visible(client_id, department_id, assignee_id, created_by, is_urgent, status)
      or (public.auth_role() = 'employee' and (
        assignee_id = auth.uid() or assigned_by = auth.uid()
        or public.ticket_reassignment_actor(id, auth.uid())
      ))
  end
);

drop policy if exists tickets_update on public.tickets;
create policy tickets_update on public.tickets for update to authenticated using (
  public.auth_role() in ('super_admin', 'manager', 'team_lead')
  or case when public.ticket_row_created_by_client(created_by, client_id)
    then (public.auth_role() = 'client' and client_id = public.my_client_id())
      or public.can_manage_client_ticket(client_id)
    else public.ticket_visible(client_id, department_id, assignee_id, created_by, is_urgent, status)
      or (public.auth_role() = 'employee' and (
        assignee_id = auth.uid() or assigned_by = auth.uid()
        or public.ticket_reassignment_actor(id, auth.uid())
      ))
  end
) with check (true);

-- Keep the existing no-linked-task and closed-client-ticket deletion rules.
drop policy if exists tickets_delete on public.tickets;
create policy tickets_delete on public.tickets for delete to authenticated using (
  not exists (select 1 from public.tasks task where task.ticket_id = id)
  and (
    (not public.ticket_row_created_by_client(created_by, client_id)
      and public.auth_role() in ('super_admin', 'manager'))
    or (public.ticket_row_created_by_client(created_by, client_id) and status = 'closed'
      and public.can_manage_client_ticket(client_id))
    or public.client_can_delete_ticket(id)
  )
);

-- Preserve the existing write guard and allow direct handling-team Employees
-- to edit client-raised tickets. Hierarchy/POC viewers remain read-only.
create or replace function public.guard_ticket_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role := public.auth_role();
  v_is_claim boolean;
begin
  if current_setting('app.bypass_guard', true) = 'on' then return new; end if;
  if v_uid is null then raise exception 'You must be signed in'; end if;
  if v_role is null then raise exception 'Your account is not active yet'; end if;
  if tg_op = 'UPDATE' and old.status = 'closed' then
    raise exception 'This ticket is closed and cannot be changed — create a new ticket for further work';
  end if;
  if tg_op = 'UPDATE' and new.status = 'closed' and old.status <> 'closed' then
    raise exception 'Closing a ticket requires using the close action';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := v_uid;
    if v_role = 'client' then
      new.client_id := public.my_client_id();
      new.status := 'unassigned';
      new.assignee_id := null;
      new.assigned_by := null;
      new.assigned_at := null;
      new.department_id := null;
    else
      if new.is_urgent and v_role = 'employee' then
        raise exception 'Only managers and super admins can mark tickets urgent';
      end if;
      if new.assignee_id is not null then
        if not public.can_assign(new.assignee_id) then
          raise exception 'You cannot assign tickets to this person';
        end if;
        new.assigned_by := v_uid;
        new.assigned_at := now();
      end if;
    end if;
    if new.ecommerce_account_id is not null and not exists (
      select 1 from public.ecommerce_accounts account
      where account.id = new.ecommerce_account_id and account.client_id = new.client_id
    ) then raise exception 'That e-commerce account does not belong to this client'; end if;
    return new;
  end if;
  v_is_claim := old.assignee_id is null and old.is_urgent and old.status <> 'closed'
    and coalesce(new.assignee_id = v_uid, false)
    and public.only_changed(to_jsonb(old), to_jsonb(new),
      array['assignee_id', 'assigned_by', 'assigned_at', 'updated_at']);
  if v_role = 'client' then
    if coalesce(old.created_by <> v_uid, true) or old.status <> 'unassigned' then
      raise exception 'You can only edit your own tickets while they are still unassigned';
    end if;
    if not public.only_changed(to_jsonb(old), to_jsonb(new),
      array['subject', 'description', 'details', 'priority', 'is_urgent', 'ecommerce_account_id', 'updated_at']) then
      raise exception 'You can only change the subject, description, details, priority, urgency and e-commerce account';
    end if;
  elsif v_role = 'employee' and not v_is_claim then
    if not (coalesce(old.assignee_id = v_uid, false)
      or coalesce(old.created_by = v_uid, false)
      or (public.ticket_created_by_client(old.id)
        and public.can_manage_client_ticket(old.client_id))) then
      raise exception 'You can only update tickets assigned to you or clients you handle';
    end if;
    if public.ticket_created_by_client(old.id)
       and (new.client_id is distinct from old.client_id
         or new.created_by is distinct from old.created_by) then
      raise exception 'The client and creator of a client request cannot be changed';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.close_ticket(p_ticket_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ticket public.tickets%rowtype;
begin
  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found then raise exception 'Ticket not found'; end if;
  if v_ticket.status = 'closed' then raise exception 'This ticket is already closed'; end if;
  if not (
    public.auth_role() in ('super_admin', 'manager')
    or (public.auth_role() = 'client' and v_ticket.client_id = public.my_client_id())
    or (public.ticket_created_by_client(p_ticket_id)
      and public.can_manage_client_ticket(v_ticket.client_id))
  ) then raise exception 'You cannot close this ticket'; end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.tickets set status = 'closed', closed_at = now() where id = p_ticket_id;
end $$;

create or replace function public.reopen_ticket(p_ticket_id uuid, p_feedback text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ticket public.tickets%rowtype;
  v_reopened integer;
begin
  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found then raise exception 'Ticket not found'; end if;
  if v_ticket.status <> 'closed' then raise exception 'Only a closed ticket can be reopened'; end if;
  if public.auth_role() in ('super_admin', 'manager') then
    null;
  elsif public.auth_role() = 'client' and v_ticket.client_id = public.my_client_id() then
    if length(trim(coalesce(p_feedback, ''))) = 0 then
      raise exception 'Please tell us what needs to change before sending this back';
    end if;
  elsif public.ticket_created_by_client(p_ticket_id)
      and public.can_manage_client_ticket(v_ticket.client_id) then
    null;
  else
    raise exception 'You cannot reopen this ticket';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.tickets set status = 'assigned' where id = p_ticket_id;
  update public.tasks set status = 'changes_requested'
    where ticket_id = p_ticket_id and status = 'completed';
  get diagnostics v_reopened = row_count;
  if v_reopened = 0 then raise exception 'This ticket has no completed tasks to reopen'; end if;
end $$;

-- Viewing a ticket must never imply permission to add or remove its files.
drop policy if exists ticket_attachments_insert on public.ticket_attachments;
create policy ticket_attachments_insert on public.ticket_attachments for insert to authenticated
  with check (uploaded_by = auth.uid() and public.can_manage_ticket(ticket_id));
drop policy if exists ticket_attachments_delete on public.ticket_attachments;
create policy ticket_attachments_delete on public.ticket_attachments for delete to authenticated
  using ((uploaded_by = auth.uid() or public.is_super_admin())
    and (not public.ticket_created_by_client(ticket_id) or public.can_manage_ticket(ticket_id)));
drop policy if exists ticket_files_insert on storage.objects;
create policy ticket_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ticket-files' and public.can_manage_ticket(public.try_uuid((storage.foldername(name))[1])));
drop policy if exists ticket_files_delete on storage.objects;
create policy ticket_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ticket-files'
    and (not public.ticket_created_by_client(public.try_uuid((storage.foldername(name))[1]))
      or public.can_manage_ticket(public.try_uuid((storage.foldername(name))[1])))
    and (public.is_super_admin() or exists (
      select 1 from public.ticket_attachments attachment
      where attachment.storage_path = storage.objects.name and attachment.uploaded_by = auth.uid()
    )));

-- A client ticket's client can appear in an employee's task form only when the
-- employee currently belongs to the handling/POC reporting chain.
create or replace function public.can_see_client(p_client_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case public.auth_role()
    when 'super_admin' then true
    when 'manager' then true
    when 'team_lead' then true
    when 'employee' then public.client_ticket_staff_access(p_client_id)
      or exists (select 1 from public.tasks task where task.client_id = p_client_id
        and (task.assignee_id = auth.uid() or task.created_by = auth.uid()
          or (task.assigned_by = auth.uid() and public.can_see_task(task.id))
          or (task.is_urgent and task.status not in ('completed', 'cancelled'))))
    when 'client' then p_client_id = public.my_client_id()
    else false
  end, false)
$$;

-- The list and count RPCs must follow the ticket RLS policy for Employees.
create or replace function public.staff_ticket_status_counts()
returns table (unassigned_count bigint, assigned_count bigint, closed_count bigint)
language sql stable security invoker set search_path = public as $$
  select (select count(*) from public.tickets where status = 'unassigned'),
         (select count(*) from public.tickets where status = 'assigned'),
         (select count(*) from public.tickets where status = 'closed')
  where public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
$$;

create or replace function public.ticket_task_assignees(p_ticket_id uuid)
returns table (id uuid, full_name text, avatar_url text, role public.app_role)
language sql stable security definer set search_path = public as $$
  select distinct profile.id, profile.full_name, profile.avatar_url, profile.role
  from public.tasks task
  join public.profiles profile on profile.id = task.assignee_id
  where task.ticket_id = p_ticket_id
    and public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
    and public.can_see_ticket(p_ticket_id)
    and (public.auth_role() <> 'employee' or public.can_see_task(task.id))
  order by profile.full_name, profile.id
$$;

create or replace function public.staff_ticket_page_bundle(p_status text default 'unassigned', p_page_size integer default 50)
returns table (actor_role public.app_role, tickets jsonb, unassigned_count bigint, assigned_count bigint, closed_count bigint)
language sql stable security invoker set search_path = public as $$
  with actor as (
    select public.auth_role() as role where public.auth_role() in ('super_admin', 'manager', 'team_lead', 'employee')
  ), counts as (
    select (select count(*) from public.tickets where status = 'unassigned') as unassigned_count,
           (select count(*) from public.tickets where status = 'assigned') as assigned_count,
           (select count(*) from public.tickets where status = 'closed') as closed_count
  ), page as (
    select ticket.id, ticket.ticket_number, ticket.client_id, ticket.category,
           ticket.subject, ticket.priority, ticket.is_urgent, ticket.status, ticket.created_at
    from public.tickets ticket where ticket.status = p_status::public.ticket_status
    order by ticket.created_at desc, ticket.id asc
    limit greatest(1, least(coalesce(p_page_size, 50), 100)) + 1
  )
  select actor.role,
    coalesce(jsonb_agg(jsonb_build_object(
      'id', ticket.id, 'ticket_number', ticket.ticket_number, 'client_id', ticket.client_id,
      'category', ticket.category, 'subject', ticket.subject, 'priority', ticket.priority,
      'is_urgent', ticket.is_urgent, 'status', ticket.status, 'created_at', ticket.created_at,
      'client', case when client.id is null then null else jsonb_build_object(
        'id', client.id, 'company_name', client.company_name,
        'company_profile_image_path', client.company_profile_image_path) end
    ) order by ticket.created_at desc, ticket.id asc) filter (where ticket.id is not null), '[]'::jsonb),
    counts.unassigned_count, counts.assigned_count, counts.closed_count
  from actor cross join counts
  left join page ticket on true
  left join public.clients client on client.id = ticket.client_id
  group by actor.role, counts.unassigned_count, counts.assigned_count, counts.closed_count
$$;

notify pgrst, 'reload schema';
commit;
