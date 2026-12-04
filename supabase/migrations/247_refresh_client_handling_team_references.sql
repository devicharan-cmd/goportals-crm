-- Refresh stored database functions after migration 246 renamed client_team.
-- PostgreSQL keeps the SQL/PLpgSQL function source text, so functions that
-- mention the old relation name otherwise fail at runtime with 42P01.
-- This only replaces the relation reference in existing function definitions;
-- it does not copy, delete, or alter any client/team data.
begin;

do $$
declare
  fn record;
  refreshed_definition text;
begin
  for fn in
    select pg_get_functiondef(p.oid) as definition
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and p.prosrc like '%client_team%'
  loop
    refreshed_definition := replace(fn.definition, 'client_team', 'client_handling_team');
    execute refreshed_definition;
  end loop;
end
$$;

notify pgrst, 'reload schema';
commit;
