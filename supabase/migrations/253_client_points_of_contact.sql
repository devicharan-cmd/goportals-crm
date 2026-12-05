-- Store client-facing staff contacts separately from the department handling team.
create table if not exists public.client_pocs (
  client_id uuid not null references public.clients(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, profile_id)
);

alter table public.client_pocs enable row level security;

drop policy if exists client_pocs_select on public.client_pocs;
create policy client_pocs_select on public.client_pocs
  for select to authenticated
  using (
    (public.auth_role() in ('super_admin', 'manager', 'team_lead') and public.can_see_client(client_id))
    or client_id = public.my_client_id()
  );

drop policy if exists client_pocs_write on public.client_pocs;
create policy client_pocs_write on public.client_pocs
  for all to authenticated
  using (public.auth_role() in ('super_admin', 'manager'))
  with check (public.auth_role() in ('super_admin', 'manager'));

create or replace function public.guard_client_poc_staff()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.profiles p
     where p.id = new.profile_id
       and p.role <> 'client'
       and p.status = 'active'
  ) then
    raise exception 'A client point of contact must be an active staff member';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_client_poc_staff on public.client_pocs;
create trigger guard_client_poc_staff
  before insert or update of profile_id on public.client_pocs
  for each row execute function public.guard_client_poc_staff();

revoke all on public.client_pocs from anon, authenticated, public;
grant select, insert, delete on public.client_pocs to authenticated;
revoke all on function public.guard_client_poc_staff() from anon, authenticated, public;
