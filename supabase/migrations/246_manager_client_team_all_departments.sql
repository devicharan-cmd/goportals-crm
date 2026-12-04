-- Rename the internal GoPortals handling-team table, then allow managers
-- and super admins to maintain memberships across every department.
begin;

do $$
begin
  if to_regclass('public.client_team') is not null
     and to_regclass('public.client_handling_team') is null then
    alter table public.client_team rename to client_handling_team;
  end if;
end
$$;

do $$
begin
  if to_regclass('public.client_team_pkey') is not null then
    alter index public.client_team_pkey rename to client_handling_team_pkey;
  end if;
  if to_regclass('public.client_team_client_profile_idx') is not null then
    alter index public.client_team_client_profile_idx
      rename to client_handling_team_client_profile_idx;
  end if;
  if to_regclass('public.client_team_profile_client_idx') is not null then
    alter index public.client_team_profile_client_idx
      rename to client_handling_team_profile_client_idx;
  end if;
end
$$;

drop policy if exists client_team_write on public.client_handling_team;
drop policy if exists client_handling_team_write on public.client_handling_team;
create policy client_handling_team_write on public.client_handling_team
  for all to authenticated
  using (auth_role() in ('super_admin', 'manager'))
  with check (auth_role() in ('super_admin', 'manager'));

commit;
