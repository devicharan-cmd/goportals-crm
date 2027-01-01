-- Personal stars and clear history, scoped to the authenticated member.
begin;
create table public.chat_message_stars (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kept_on_clear boolean not null default false,
  primary key(message_id,profile_id)
);
alter table public.chat_message_stars enable row level security;
revoke all on public.chat_message_stars from public,anon,authenticated;
create or replace function public.chat_message_visible(p_message_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.chat_messages m
    join public.chat_members mine on mine.conversation_id=m.conversation_id and mine.profile_id=auth.uid()
    where m.id=p_message_id and public.chat_can_read(m.conversation_id)
      and (mine.cleared_at is null or m.created_at>=mine.cleared_at
        or exists(select 1 from public.chat_message_stars s where s.message_id=m.id and s.profile_id=auth.uid() and s.kept_on_clear))
      and (mine.history_from is null or m.created_at>=mine.history_from or m.id=any(mine.shared_history_ids))
      and not exists(select 1 from public.chat_personal_hidden_messages h
        where h.message_id=m.id and h.profile_id=auth.uid())
  );
$$;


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
  if p_action='clear' and v_kind='direct' then
    update public.chat_message_stars s set kept_on_clear=false from public.chat_messages m
      where s.message_id=m.id and s.profile_id=auth.uid() and m.conversation_id=p_conversation_id;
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
          and not exists(select 1 from public.chat_message_stars s where s.message_id=chat_messages.id and s.kept_on_clear)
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

create function public.chat_set_message_star(p_message_id uuid,p_starred boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not public.chat_message_visible(p_message_id) then raise exception 'Message unavailable'; end if;
  if p_starred then
    insert into public.chat_message_stars(message_id,profile_id) values(p_message_id,auth.uid()) on conflict do nothing;
  else
    delete from public.chat_message_stars where message_id=p_message_id and profile_id=auth.uid();
  end if;
end $$;
create function public.chat_my_stars(p_conversation_id uuid)
returns setof uuid language sql stable security definer set search_path=public as $$
  select s.message_id from public.chat_message_stars s join public.chat_messages m on m.id=s.message_id
  where s.profile_id=auth.uid() and m.conversation_id=p_conversation_id and public.chat_message_visible(m.id);
$$;
create function public.chat_clear_personal(p_conversation_id uuid,p_keep_starred boolean,p_before timestamptz)
returns void language plpgsql security definer set search_path=public as $$
declare
  v_cutoff timestamptz; v_members integer; v_cleared integer;
  paths text[]; v_path text; asset record; kept uuid[];
begin
  perform 1 from public.chat_conversations where id=p_conversation_id and kind='direct' for update;
  if not found or auth.uid() is null or not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  if p_before is null then raise exception 'Invalid cutoff'; end if;
  if p_keep_starred then
    select coalesce(array_agg(s.message_id),'{}'::uuid[]) into kept
    from public.chat_message_stars s join public.chat_messages m on m.id=s.message_id
    where s.profile_id=auth.uid() and m.conversation_id=p_conversation_id and public.chat_message_visible(m.id);
  else kept := '{}'::uuid[]; end if;
  update public.chat_message_stars s set kept_on_clear=(s.message_id=any(kept))
  from public.chat_messages m where s.message_id=m.id and s.profile_id=auth.uid() and m.conversation_id=p_conversation_id;
  update public.chat_members set cleared_at=greatest(cleared_at,least(p_before,clock_timestamp()))
  where conversation_id=p_conversation_id and profile_id=auth.uid();
  select count(*),count(cleared_at),min(cleared_at) into v_members,v_cleared,v_cutoff
  from public.chat_members where conversation_id=p_conversation_id;
  if v_members=2 and v_cleared=2 then
      with removed as (
        delete from public.chat_messages
        where conversation_id=p_conversation_id and created_at<v_cutoff
          and not exists(select 1 from public.chat_message_stars s where s.message_id=chat_messages.id and s.kept_on_clear)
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
end $$;
revoke all on function public.chat_set_message_star(uuid,boolean),public.chat_my_stars(uuid),public.chat_clear_personal(uuid,boolean,timestamptz) from public,anon;
grant execute on function public.chat_set_message_star(uuid,boolean),public.chat_my_stars(uuid),public.chat_clear_personal(uuid,boolean,timestamptz) to authenticated;
create or replace function public.chat_messages_before_base(p_conversation_id uuid,p_before_at timestamptz default null,
  p_before_id uuid default null,p_limit integer default 100)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_read(p_conversation_id) then
    (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'senderId',x.sender_id,'senderName',p.full_name,'kind',x.kind,
      'body',case when x.deleted_at is null then x.body else 'This message was deleted' end,'replyTo',x.reply_to,
      'createdAt',x.created_at,'editedAt',x.edited_at,'deletedAt',x.deleted_at,
      'attachmentPath',case when x.deleted_at is null then x.attachment_path end,
      'attachmentName',x.attachment_name,'attachmentType',x.attachment_type,'forwardedFrom',x.forwarded_from,
      'reactions',(select coalesce(jsonb_agg(jsonb_build_object('emoji',r.emoji,'profileId',r.profile_id)),'[]'::jsonb)
        from public.chat_reactions r where r.message_id=x.id),
      'pollOptions',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,
        'votes',(select count(*) from public.chat_poll_votes v where v.option_id=o.id),
        'mine',exists(select 1 from public.chat_poll_votes v where v.option_id=o.id and v.profile_id=auth.uid()))
        order by o.sort_order),'[]'::jsonb) from public.chat_poll_options o where o.message_id=x.id)
      ) order by x.created_at,x.id),'[]'::jsonb)
     from (select * from public.chat_messages where conversation_id=p_conversation_id
       and public.chat_message_visible(id)
       and (p_before_at is null or (created_at,id)<(p_before_at,p_before_id))
       order by created_at desc,id desc limit greatest(1,least(coalesce(p_limit,100),200))) x
     left join public.profiles p on p.id=x.sender_id)
    else '[]'::jsonb end;
$$;


create or replace function public.chat_inbox_item(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'id',c.id,'kind',c.kind,'audience',c.audience,'clientId',c.client_id,'title',c.title,
    'creatorId',c.created_by,'imagePath',c.image_path,'updatedAt',c.updated_at,
    'lastReadAt',mine.last_read_at,'pinnedAt',mine.pinned_at,'mutedUntil',mine.muted_until,
    'members',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,
      'avatar',p.avatar_url,'role',p.role,'admin',m.is_admin)), '[]'::jsonb)
      from public.chat_members m join public.profiles p on p.id=m.profile_id where m.conversation_id=c.id),
    'lastMessage',(select jsonb_build_object('body',case when m.deleted_at is null then m.body else 'This message was deleted' end,
      'kind',m.kind,'senderId',m.sender_id,'senderName',(select full_name from public.profiles where id=m.sender_id),'createdAt',m.created_at,'deletedAt',m.deleted_at) from public.chat_messages m
      where m.conversation_id=c.id and public.chat_message_visible(m.id)
      order by m.created_at desc,m.id desc limit 1),
    'reactionPreview',(select jsonb_build_object('emoji',r.emoji,'actorId',r.profile_id,
      'actorName',p.full_name,'body',m.body,'attachmentName',m.attachment_name,'kind',m.kind,'createdAt',r.updated_at)
      from public.chat_reactions r join public.chat_messages m on m.id=r.message_id
      join public.profiles p on p.id=r.profile_id
      where m.conversation_id=c.id and m.deleted_at is null and public.chat_message_visible(m.id)
        and (r.profile_id=auth.uid() or m.sender_id=auth.uid())
        and r.updated_at is not null
        and r.updated_at>coalesce((select max(last.created_at) from public.chat_messages last
          where last.conversation_id=c.id and public.chat_message_visible(last.id)), '-infinity'::timestamptz)
      order by r.updated_at desc,r.message_id desc limit 1),
    'unread',(select count(*) from public.chat_messages m where m.conversation_id=c.id
      and public.chat_message_visible(m.id) and m.sender_id is distinct from auth.uid() and m.kind<>'system' and m.deleted_at is null
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))))
  from public.chat_conversations c join public.chat_members mine on mine.conversation_id=c.id
  where c.id=p_conversation_id and mine.profile_id=auth.uid() and public.chat_can_read(c.id)
    and (mine.personal_deleted_at is null or exists (
      select 1 from public.chat_messages newer where newer.conversation_id=c.id
        and newer.created_at>mine.personal_deleted_at and public.chat_message_visible(newer.id)
    ));
$$;

notify pgrst,'reload schema';
commit;
