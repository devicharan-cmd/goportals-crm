-- Clear direct chats per member. Remove only history cleared by both members.
begin;

-- A personal deletion hides one message for one member across devices.
create table public.chat_personal_hidden_messages (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key(message_id,profile_id)
);
alter table public.chat_personal_hidden_messages enable row level security;
revoke all on public.chat_personal_hidden_messages from public,anon,authenticated;

create or replace function public.chat_message_visible(p_message_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.chat_messages m
    join public.chat_members mine on mine.conversation_id=m.conversation_id and mine.profile_id=auth.uid()
    where m.id=p_message_id and public.chat_can_read(m.conversation_id)
      and (mine.cleared_at is null or m.created_at>=mine.cleared_at)
      and (mine.history_from is null or m.created_at>=mine.history_from or m.id=any(mine.shared_history_ids))
      and not exists(select 1 from public.chat_personal_hidden_messages h
        where h.message_id=m.id and h.profile_id=auth.uid())
  );
$$;

create function public.chat_delete_direct_for_me(p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not public.chat_message_visible(p_message_id)
    or not exists(select 1 from public.chat_messages m join public.chat_conversations c on c.id=m.conversation_id
      where m.id=p_message_id and c.kind='direct') then
    raise exception 'Message unavailable';
  end if;
  insert into public.chat_personal_hidden_messages(message_id,profile_id)
    values(p_message_id,auth.uid()) on conflict do nothing;
  insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id,message_id)
    select auth.uid(),conversation_id,'personal_message_hidden',auth.uid(),p_message_id from public.chat_messages where id=p_message_id
    on conflict(profile_id) do update set conversation_id=excluded.conversation_id,event_kind='personal_message_hidden',
      actor_id=excluded.actor_id,is_typing=null,message_id=excluded.message_id,version=chat_events.version+1,updated_at=now();
end $$;
revoke all on function public.chat_delete_direct_for_me(uuid) from public,anon;
grant execute on function public.chat_delete_direct_for_me(uuid) to authenticated;

create or replace function public.chat_set_preference(p_conversation_id uuid,p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_kind text;
  v_cutoff timestamptz;
  v_members integer;
  v_cleared integer;
  paths text[];
  v_path text;
  asset record;
begin
  if p_action is null or p_action not in ('pin','unpin','mute','unmute','clear') then
    raise exception 'Invalid action';
  end if;
  -- Serialize simultaneous clears before updating either member.
  if p_action='clear' then
    select kind into v_kind from public.chat_conversations where id=p_conversation_id for update;
  end if;
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  if p_action='clear' and v_kind='group' and not public.chat_is_admin(p_conversation_id) then
    raise exception 'Group admin required';
  end if;
  update public.chat_members set
    pinned_at=case when p_action='pin' then now() when p_action='unpin' then null else pinned_at end,
    muted_until=case when p_action='mute' then now()+interval '8 hours' when p_action='unmute' then null else muted_until end,
    cleared_at=case when p_action='clear' then clock_timestamp() else cleared_at end
  where conversation_id=p_conversation_id and profile_id=auth.uid();

  if p_action='clear' and v_kind='direct' then
    select count(*),count(cleared_at),min(cleared_at)
      into v_members,v_cleared,v_cutoff
      from public.chat_members where conversation_id=p_conversation_id;
    if v_members=2 and v_cleared=2 then
      with removed as (
        delete from public.chat_messages
        where conversation_id=p_conversation_id and created_at<v_cutoff
        returning attachment_path
      )
      select coalesce(array_agg(distinct attachment_path) filter(where attachment_path is not null),'{}'::text[])
        into paths from removed;
      foreach v_path in array paths loop
        for asset in select id,scope,sha256 from public.chat_file_assets where storage_path=v_path loop
          perform pg_advisory_xact_lock(hashtextextended(asset.scope||':'||asset.sha256,0));
          delete from public.chat_file_assets where id=asset.id
            and not exists(select 1 from public.chat_messages where attachment_path=v_path)
            and not exists(select 1 from public.chat_conversations where image_path=v_path);
        end loop;
        if not exists(select 1 from public.chat_messages where attachment_path=v_path)
          and not exists(select 1 from public.chat_conversations where image_path=v_path)
          and not exists(select 1 from public.chat_file_assets where storage_path=v_path) then
          insert into public.chat_file_cleanup_queue(path,conversation_id) values(v_path,p_conversation_id)
            on conflict(path) do nothing;
        end if;
      end loop;
    end if;
    insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id)
      values(auth.uid(),p_conversation_id,'personal_history_cleared',auth.uid())
      on conflict(profile_id) do update set conversation_id=excluded.conversation_id,event_kind=excluded.event_kind,
        actor_id=excluded.actor_id,is_typing=null,message_id=null,version=chat_events.version+1,updated_at=now();
  end if;
end $$;

notify pgrst,'reload schema';
commit;
