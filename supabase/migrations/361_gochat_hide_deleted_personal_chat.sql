-- Keep deleted personal chats out of the inbox until reopened or new activity arrives.
begin;
alter table public.chat_members add column personal_deleted_at timestamptz;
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
      where m.conversation_id=c.id and public.chat_message_visible(m.id) and m.created_at>coalesce(mine.cleared_at,'-infinity'::timestamptz)
      order by m.created_at desc,m.id desc limit 1),
    'reactionPreview',(select jsonb_build_object('emoji',r.emoji,'actorId',r.profile_id,
      'actorName',p.full_name,'body',m.body,'attachmentName',m.attachment_name,'kind',m.kind,'createdAt',r.updated_at)
      from public.chat_reactions r join public.chat_messages m on m.id=r.message_id
      join public.profiles p on p.id=r.profile_id
      where m.conversation_id=c.id and m.deleted_at is null and public.chat_message_visible(m.id)
        and m.created_at>coalesce(mine.cleared_at,'-infinity'::timestamptz)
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
create or replace function public.chat_inbox()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(public.chat_inbox_item(c.id) order by mine.pinned_at desc nulls last,c.updated_at desc,c.id desc)
    filter (where public.chat_inbox_item(c.id) is not null),'[]'::jsonb)
  from public.chat_members mine join public.chat_conversations c on c.id=mine.conversation_id
  where mine.profile_id=auth.uid() and public.chat_can_read(c.id);
$$;
create or replace function public.chat_start_direct(p_other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me public.profiles%rowtype; v_other public.profiles%rowtype; v_client uuid; v_id uuid;
begin
  select * into v_me from public.profiles where id = auth.uid() and status = 'active';
  select * into v_other from public.profiles where id = p_other and status = 'active';
  if v_me.id is null or v_other.id is null or v_me.id = v_other.id then raise exception 'Recipient unavailable'; end if;
  if v_me.role = 'client' or v_other.role = 'client' then
    if v_me.role = 'client' and v_other.role = 'client' then raise exception 'Client to client chat is unavailable'; end if;
    select id into v_client from public.clients where owner_id = case when v_me.role = 'client' then v_me.id else v_other.id end and status = 'active';
    if v_client is null or not public.chat_can_message_client(v_client, v_me.id) or not public.chat_can_message_client(v_client, v_other.id) then
      raise exception 'Client chat unavailable';
    end if;
  end if;
  select c.id into v_id from public.chat_conversations c
  where c.kind = 'direct' and exists (select 1 from public.chat_members m where m.conversation_id = c.id and m.profile_id = v_me.id)
    and exists (select 1 from public.chat_members m where m.conversation_id = c.id and m.profile_id = v_other.id)
  limit 1;
  if v_id is not null then
    update public.chat_members set personal_deleted_at=null where conversation_id=v_id and profile_id=v_me.id;
    return v_id;
  end if;
  insert into public.chat_conversations(kind, audience, client_id, created_by, direct_key)
    values ('direct', case when v_client is null then 'staff' else 'client' end, v_client, v_me.id,
      least(v_me.id::text,v_other.id::text) || ':' || greatest(v_me.id::text,v_other.id::text))
    on conflict (direct_key) do update set direct_key = excluded.direct_key returning id into v_id;
  insert into public.chat_members(conversation_id, profile_id) values (v_id, v_me.id), (v_id, v_other.id) on conflict do nothing;
  return v_id;
end $$;
create or replace function public.chat_delete_personal(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform 1 from public.chat_conversations
    where id=p_conversation_id and kind='direct' for update;
  if not found or auth.uid() is null or not public.chat_can_read(p_conversation_id) then
    raise exception 'Personal chat unavailable';
  end if;
  perform public.chat_set_preference(p_conversation_id,'clear');
  perform public.chat_set_preference(p_conversation_id,'unpin');
  update public.chat_members set personal_deleted_at=clock_timestamp()
    where conversation_id=p_conversation_id and profile_id=auth.uid();
  insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id)
    values(auth.uid(),p_conversation_id,'personal_chat_deleted',auth.uid())
  on conflict(profile_id) do update set conversation_id=excluded.conversation_id,event_kind=excluded.event_kind,
    actor_id=excluded.actor_id,is_typing=null,message_id=null,version=chat_events.version+1,updated_at=now();
end $$;
notify pgrst,'reload schema';
commit;
