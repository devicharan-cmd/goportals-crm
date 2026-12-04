-- Remove the unused client lifecycle-stage field.
-- Account status (pending, active, suspended, rejected) remains unchanged.

alter table if exists public.clients
  drop column if exists stage;

drop type if exists public.client_stage;
