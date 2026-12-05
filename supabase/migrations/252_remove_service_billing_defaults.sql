-- Service catalog entries no longer carry default prices or billing types.
-- Per-client pricing remains in client_services.
begin;

alter table public.services drop column if exists default_price;
alter table public.services drop column if exists default_billing_type;

notify pgrst, 'reload schema';
commit;
