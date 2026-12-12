-- Staff no longer create tickets. Keep client ticket creation unchanged.
begin;

drop policy if exists tickets_insert on public.tickets;
create policy tickets_insert on public.tickets
  for insert to authenticated
  with check (
    public.auth_role() = 'client'
    and client_id = public.my_client_id()
  );

commit;
