-- Notify the affected staff member when their client POC access is removed.
begin;

create or replace function public.notify_client_poc_removal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_name text;
begin
  select company_name into v_company_name
  from public.clients
  where id = old.client_id;

  insert into public.notifications (recipient_id, type, title, body, client_id)
  select old.profile_id,
         'client_poc_removed',
         'Removed as a client point of contact',
         format('You are no longer a point of contact for %s.', coalesce(v_company_name, 'a client')),
         old.client_id
  from public.profiles profile
  where profile.id = old.profile_id
    and profile.status = 'active';

  return old;
end
$$;

revoke all on function public.notify_client_poc_removal() from public, anon, authenticated;

drop trigger if exists notify_client_poc_removal on public.client_pocs;
create trigger notify_client_poc_removal
  after delete on public.client_pocs
  for each row execute function public.notify_client_poc_removal();

commit;
