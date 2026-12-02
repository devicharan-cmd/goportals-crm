-- The invites tab orders by creation time on every load.
begin;

create index if not exists invites_created_at_idx
  on public.invites (created_at desc);

notify pgrst, 'reload schema';
commit;
