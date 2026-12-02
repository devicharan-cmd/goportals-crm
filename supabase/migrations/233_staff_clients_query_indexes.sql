-- The staff client directory embeds client_team rows for each listed client.
-- Keep both RLS membership checks and the embedded lookup index-backed.

begin;

create index if not exists client_team_client_profile_idx
  on public.client_team (client_id, profile_id);

create index if not exists client_team_profile_client_idx
  on public.client_team (profile_id, client_id);

notify pgrst, 'reload schema';

commit;
