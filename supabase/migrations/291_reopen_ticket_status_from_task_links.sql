-- Keep reopened ticket status consistent with whether it has linked tasks.
begin;

create or replace function public.reopen_ticket(p_ticket_id uuid, p_feedback text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ticket public.tickets%rowtype;
  v_role public.app_role := public.auth_role();
begin
  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found then raise exception 'Ticket not found'; end if;
  if v_ticket.status <> 'closed' then raise exception 'Only a closed ticket can be reopened'; end if;

  if v_role in ('super_admin', 'manager') then
    null;
  elsif v_role = 'client'
    and v_ticket.client_id = public.my_client_id()
    and v_ticket.created_by = auth.uid() then
    null;
  else
    raise exception 'You cannot reopen this ticket';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
  update public.tickets
     set status = case
       when exists (
         select 1 from public.tasks task where task.ticket_id = p_ticket_id
       ) then 'assigned'::public.ticket_status
       else 'unassigned'::public.ticket_status
     end
   where id = p_ticket_id;
end $$;

do $$
declare
   v_previous_bypass text := current_setting('app.bypass_guard', true);
begin
   perform set_config('app.bypass_guard', 'on', true);
   alter table public.tickets disable trigger tickets_log_activity;
   alter table public.tickets disable trigger tickets_notify;
   with expected_status as (
     select ticket.id,
            case
              when exists (
                select 1 from public.tasks task where task.ticket_id = ticket.id
              ) then 'assigned'::public.ticket_status
              else 'unassigned'::public.ticket_status
            end as value
     from public.tickets ticket
     where ticket.status <> 'closed'
   )
   update public.tickets ticket
      set status = expected_status.value
     from expected_status
    where ticket.id = expected_status.id
      and ticket.status is distinct from expected_status.value;
   alter table public.tickets enable trigger tickets_notify;
   alter table public.tickets enable trigger tickets_log_activity;
   perform set_config('app.bypass_guard', coalesce(v_previous_bypass, ''), true);
end
$$;

revoke all on function public.reopen_ticket(uuid, text) from public, anon;
grant execute on function public.reopen_ticket(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
