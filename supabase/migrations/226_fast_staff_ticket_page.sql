-- Return the first staff ticket page and its tab counts in one RLS-respecting
-- request. No ticket data or authorization rule is changed.

begin;

create or replace function public.staff_ticket_page_bundle(
  p_status text default 'unassigned',
  p_page_size integer default 50
)
returns table (
  actor_role public.app_role,
  tickets jsonb,
  unassigned_count bigint,
  assigned_count bigint,
  closed_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  with actor as (
    select public.auth_role() as role
    where public.auth_role() in ('super_admin', 'manager', 'team_lead')
  ),
  counts as (
    select
      count(*) filter (where ticket.status = 'unassigned') as unassigned_count,
      count(*) filter (where ticket.status = 'assigned') as assigned_count,
      count(*) filter (where ticket.status = 'closed') as closed_count
    from public.tickets ticket
  ),
  page as (
    select ticket.*
    from public.tickets ticket
    where ticket.status::text = p_status
    order by ticket.created_at desc, ticket.id asc
    limit greatest(1, least(coalesce(p_page_size, 50), 100)) + 1
  )
  select
    actor.role,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', ticket.id,
          'ticket_number', ticket.ticket_number,
          'client_id', ticket.client_id,
          'category', ticket.category,
          'subject', ticket.subject,
          'priority', ticket.priority,
          'is_urgent', ticket.is_urgent,
          'status', ticket.status,
          'created_at', ticket.created_at,
          'client', case when client.id is null then null else jsonb_build_object(
            'id', client.id,
            'company_name', client.company_name,
            'company_profile_image_path', client.company_profile_image_path
          ) end
        )
        order by ticket.created_at desc, ticket.id asc
      ) filter (where ticket.id is not null),
      '[]'::jsonb
    ) as tickets,
    counts.unassigned_count,
    counts.assigned_count,
    counts.closed_count
  from actor
  cross join counts
  left join page ticket on true
  left join public.clients client on client.id = ticket.client_id
  group by actor.role, counts.unassigned_count, counts.assigned_count, counts.closed_count;
$$;

revoke all on function public.staff_ticket_page_bundle(text, integer) from public, anon;
grant execute on function public.staff_ticket_page_bundle(text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
