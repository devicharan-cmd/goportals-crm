-- The portal Tickets tabs need both counts on every first render. Return both
-- from one RLS-respecting scan rather than issuing two exact-count requests.
create or replace function public.client_ticket_status_counts()
returns table (open_count bigint, closed_count bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select
    count(*) filter (where ticket.status <> 'closed') as open_count,
    count(*) filter (where ticket.status = 'closed') as closed_count
  from public.tickets ticket;
$$;

revoke all on function public.client_ticket_status_counts() from public, anon;
grant execute on function public.client_ticket_status_counts() to authenticated;

notify pgrst, 'reload schema';
