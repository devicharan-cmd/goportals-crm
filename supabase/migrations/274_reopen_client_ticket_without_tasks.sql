-- Reopening a closed ticket is a ticket action, even when no linked task exists.
-- Keep one RPC signature so PostgREST can resolve the call unambiguously.
begin;

drop function if exists public.reopen_ticket(uuid);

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
  -- The status trigger records closed -> assigned with auth.uid() as actor.
  -- The closed_at trigger clears the closed timestamp automatically.
  update public.tickets set status = 'assigned' where id = p_ticket_id;
end $$;

revoke all on function public.reopen_ticket(uuid, text) from public, anon;
grant execute on function public.reopen_ticket(uuid, text) to authenticated;

commit;
