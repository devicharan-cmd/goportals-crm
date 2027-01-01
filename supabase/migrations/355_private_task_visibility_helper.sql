-- Keep the RLS helper outside the exposed PostgREST schema.
begin;
create schema if not exists gochat_private;
revoke all on schema gochat_private from public, anon;
grant usage on schema gochat_private to authenticated;
alter function public.employee_visible_task_ids() set schema gochat_private;
notify pgrst, 'reload schema';
commit;
