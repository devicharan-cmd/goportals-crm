-- One screen presenter per call. Leases expire if a browser disconnects.
begin;
create table public.chat_call_screen_shares (
  call_id uuid primary key references public.chat_calls(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null
);
alter table public.chat_call_screen_shares enable row level security;
revoke all on public.chat_call_screen_shares from public, anon, authenticated;

create function public.chat_call_screen_share(p_call_id uuid, p_action text, p_session_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.chat_call_screen_shares%rowtype;
begin
  if not public.chat_call_access(p_call_id) then raise exception 'Call unavailable'; end if;
  if p_action not in ('status','claim','renew','release') or
    (p_action<>'status' and p_session_id is null) then raise exception 'Invalid screen share action'; end if;
  -- Serialize claims, renewals and releases with call termination.
  if p_action<>'status' then
    perform 1 from public.chat_calls where id=p_call_id and status<>'ended' for update;
    if not found then raise exception 'Call unavailable'; end if;
  end if;
  if p_action='claim' then
    insert into public.chat_call_screen_shares(call_id,profile_id,session_id,expires_at)
      values(p_call_id,auth.uid(),p_session_id,now()+interval '20 seconds')
    on conflict(call_id) do update set profile_id=excluded.profile_id,
      session_id=excluded.session_id, expires_at=excluded.expires_at
    where chat_call_screen_shares.expires_at<=now()
      or (chat_call_screen_shares.profile_id=auth.uid() and chat_call_screen_shares.session_id=p_session_id)
      or not exists(select 1 from public.chat_call_participants p where p.call_id=p_call_id
        and p.profile_id=chat_call_screen_shares.profile_id and p.status='joined');
  elsif p_action='renew' then
    update public.chat_call_screen_shares set expires_at=now()+interval '20 seconds'
      where call_id=p_call_id and profile_id=auth.uid() and session_id=p_session_id and expires_at>now();
  elsif p_action='release' then
    delete from public.chat_call_screen_shares
      where call_id=p_call_id and profile_id=auth.uid() and session_id=p_session_id;
  end if;
  select * into s from public.chat_call_screen_shares x where x.call_id=p_call_id and x.expires_at>now()
    and exists(select 1 from public.chat_call_participants p where p.call_id=p_call_id and p.profile_id=x.profile_id and p.status='joined');
  return jsonb_build_object('ownerId',s.profile_id,'mine',coalesce(s.profile_id=auth.uid() and s.session_id=p_session_id,false));
end $$;
revoke all on function public.chat_call_screen_share(uuid,text,uuid) from public, anon;
grant execute on function public.chat_call_screen_share(uuid,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
