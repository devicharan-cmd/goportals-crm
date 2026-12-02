-- Support the nested approval-card relations without changing their data or
-- the super-admin authorization rules.
begin;

create index if not exists client_services_client_idx
  on public.client_services (client_id);

notify pgrst, 'reload schema';
commit;
