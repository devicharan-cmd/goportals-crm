-- Support the filters used by the user-management page without changing
-- visibility, roles, permissions, or returned data.
begin;

create index if not exists profiles_role_status_idx
  on public.profiles (role, status);

create index if not exists clients_owner_id_idx
  on public.clients (owner_id)
  where owner_id is not null;

notify pgrst, 'reload schema';
commit;
