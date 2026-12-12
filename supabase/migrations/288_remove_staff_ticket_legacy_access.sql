-- Staff can no longer raise tickets. Apply the client-based access rules to
-- every ticket row, including historical rows created before that change.
begin;

create or replace function public.ticket_visible(
  p_client_id uuid,
  p_department_id uuid,
  p_assignee_id uuid,
  p_created_by uuid,
  p_is_urgent boolean,
  p_status public.ticket_status
) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (public.auth_role() = 'client' and p_client_id = public.my_client_id())
    or public.client_ticket_staff_access(p_client_id),
    false
  )
$$;

create or replace function public.can_see_ticket(p_ticket_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select public.ticket_visible(
      ticket.client_id, ticket.department_id, ticket.assignee_id,
      ticket.created_by, ticket.is_urgent, ticket.status
    )
    from public.tickets ticket where ticket.id = p_ticket_id
  ), false)
$$;

create or replace function public.can_manage_ticket(p_ticket_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select public.can_manage_client_ticket(ticket.client_id)
      or (public.auth_role() = 'client' and ticket.client_id = public.my_client_id())
    from public.tickets ticket where ticket.id = p_ticket_id
  ), false)
$$;

drop policy if exists tickets_select on public.tickets;
create policy tickets_select on public.tickets for select to authenticated using (
  public.auth_role() in ('super_admin', 'manager', 'team_lead')
  or (public.auth_role() = 'client' and client_id = public.my_client_id())
  or (public.auth_role() = 'employee'
    and client_id in (select client_id from public.staff_ticket_accessible_clients()))
);

drop policy if exists tickets_update on public.tickets;
create policy tickets_update on public.tickets for update to authenticated using (
  public.auth_role() in ('super_admin', 'manager', 'team_lead')
  or (public.auth_role() = 'client' and client_id = public.my_client_id())
  or public.can_manage_client_ticket(client_id)
) with check (true);

create or replace function public.client_can_delete_ticket(p_ticket_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.auth_role() = 'client' and exists (
    select 1 from public.tickets ticket
    where ticket.id = p_ticket_id
      and ticket.client_id = public.my_client_id()
      and ticket.created_by = auth.uid()
      and not exists (select 1 from public.tasks task where task.ticket_id = ticket.id)
  )
$$;

drop policy if exists tickets_delete on public.tickets;
create policy tickets_delete on public.tickets for delete to authenticated using (
  not exists (select 1 from public.tasks task where task.ticket_id = id)
  and ((status = 'closed' and public.can_manage_client_ticket(client_id))
    or public.client_can_delete_ticket(id))
);

-- The insert policy in migration 287 permits only clients. Keep the trigger
-- equally explicit, so a privileged path cannot revive staff ticket creation.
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
    if v_role <> 'client' then raise exception 'Only clients can raise tickets'; end if;
    new.created_by := v_uid;
    new.client_id := public.my_client_id();
    new.status := 'unassigned';
    new.assignee_id := null;
    new.assigned_by := null;
    new.assigned_at := null;
    new.department_id := null;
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
    if not public.can_manage_client_ticket(old.client_id) then
      raise exception 'You can only update tickets for clients you handle';
    end if;
    if new.client_id is distinct from old.client_id
       or new.created_by is distinct from old.created_by then
      raise exception 'The client and creator of a request cannot be changed';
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
  if not (public.can_manage_client_ticket(v_ticket.client_id)
    or (public.auth_role() = 'client' and v_ticket.client_id = public.my_client_id())) then
    raise exception 'You cannot close this ticket';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.tickets set status = 'closed', closed_at = now() where id = p_ticket_id;
end $$;

drop policy if exists ticket_attachments_delete on public.ticket_attachments;
create policy ticket_attachments_delete on public.ticket_attachments for delete to authenticated
  using ((uploaded_by = auth.uid() or public.is_super_admin())
    and public.can_manage_ticket(ticket_id));

drop policy if exists ticket_files_delete on storage.objects;
create policy ticket_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ticket-files'
    and public.can_manage_ticket(public.try_uuid((storage.foldername(name))[1]))
    and (public.is_super_admin() or exists (
      select 1 from public.ticket_attachments attachment
      where attachment.storage_path = storage.objects.name and attachment.uploaded_by = auth.uid()
    )));

drop function if exists public.ticket_row_created_by_client(uuid, uuid);
drop function if exists public.ticket_created_by_client(uuid);
drop function if exists public.ticket_reassignment_actor(uuid, uuid);

notify pgrst, 'reload schema';
commit;
