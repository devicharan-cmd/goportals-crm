-- Run client directory reads with the caller's privileges and client RLS.
-- Keep phone numbers in a separately protected table so existing app callers
-- continue to receive the same contact_phone field without base-table grants.
begin;

create table if not exists public.client_private_contacts (
  client_id uuid primary key references public.clients(id) on delete cascade,
  contact_phone text
);

alter table public.client_private_contacts enable row level security;

revoke all on public.client_private_contacts from public, anon, authenticated;
grant select (client_id, contact_phone) on public.client_private_contacts to authenticated;

drop policy if exists client_private_contacts_select on public.client_private_contacts;
create policy client_private_contacts_select
  on public.client_private_contacts for select to authenticated
  using (
    public.auth_role() in ('super_admin', 'manager')
    or exists (
      select 1 from public.clients client
      where client.id = client_private_contacts.client_id
        and client.owner_id = auth.uid()
    )
    or exists (
      select 1 from public.client_pocs poc
      where poc.client_id = client_private_contacts.client_id
        and poc.profile_id = auth.uid()
    )
  );

create or replace function public.sync_client_private_contact_phone() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.client_private_contacts (client_id, contact_phone)
  values (new.id, new.contact_phone)
  on conflict (client_id) do update
    set contact_phone = excluded.contact_phone;
  return new;
end
$$;

revoke all on function public.sync_client_private_contact_phone() from public, anon, authenticated;

drop trigger if exists clients_sync_private_contact_phone on public.clients;
drop trigger if exists clients_update_private_contact_phone on public.clients;
create trigger clients_sync_private_contact_phone
  after insert on public.clients
  for each row execute function public.sync_client_private_contact_phone();
create trigger clients_update_private_contact_phone
  after update of contact_phone on public.clients
  for each row execute function public.sync_client_private_contact_phone();

insert into public.client_private_contacts (client_id, contact_phone)
select client.id, client.contact_phone
from public.clients client
on conflict (client_id) do update
  set contact_phone = excluded.contact_phone;

create or replace view public.client_directory_records
with (security_barrier = true, security_invoker = true) as
select
  client.id,
  client.company_name,
  client.gstin,
  client.contact_name,
  client.contact_email,
  private_contact.contact_phone,
  client.timezone,
  client.whatsapp_group_link,
  client.company_profile_image_path,
  client.owner_id,
  client.status,
  client.signup_source,
  client.approved_by,
  client.approved_at,
  client.created_by,
  client.created_at,
  client.updated_at,
  client.address_line,
  client.city,
  client.state,
  client.postal_code,
  client.country,
  client.latitude,
  client.longitude,
  client.place_id,
  client.address_source
from public.clients client
left join public.client_private_contacts private_contact on private_contact.client_id = client.id
where public.auth_role() in ('super_admin', 'manager') or client.owner_id = auth.uid();

revoke all on public.client_directory_records from public, anon;
grant select on public.client_directory_records to authenticated;

notify pgrst, 'reload schema';

commit;
