-- The client overview displays three ticket counters and eight recent rows.
-- Keep the counters in the database instead of downloading historical tickets
-- into the server component only to count them in JavaScript.
create or replace function public.client_portal_ticket_overview_counts(p_month_start timestamptz)
returns table (
  open_count bigint,
  assigned_count bigint,
  closed_this_month_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    count(*) filter (where ticket.status <> 'closed') as open_count,
    count(*) filter (where ticket.status = 'assigned') as assigned_count,
    count(*) filter (where ticket.closed_at >= p_month_start) as closed_this_month_count
  from public.tickets ticket;
$$;

revoke all on function public.client_portal_ticket_overview_counts(timestamptz) from public, anon;
grant execute on function public.client_portal_ticket_overview_counts(timestamptz) to authenticated;

notify pgrst, 'reload schema';
