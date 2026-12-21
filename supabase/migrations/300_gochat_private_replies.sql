-- Allow a group member to quote a participant's group message in their direct chat.
-- The quote remains subject to access to the original group.
begin;

create or replace function public.chat_send_message(p_conversation_id uuid,p_body text,p_reply_to uuid,p_message_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_existing public.chat_messages%rowtype;
begin
  if p_message_id is null or not public.chat_can_read(p_conversation_id)
    or length(trim(coalesce(p_body,''))) not between 1 and 10000 then raise exception 'Cannot send message'; end if;
  if p_reply_to is not null and not exists(
    select 1 from public.chat_messages src where src.id=p_reply_to and (
      src.conversation_id=p_conversation_id or (
        src.deleted_at is null and src.kind<>'system' and src.sender_id<>auth.uid()
        and public.chat_can_read(src.conversation_id)
        and exists(select 1 from public.chat_conversations g where g.id=src.conversation_id and g.kind='group')
        and exists(select 1 from public.chat_members gm where gm.conversation_id=src.conversation_id and gm.profile_id=src.sender_id)
        and exists(select 1 from public.chat_conversations d where d.id=p_conversation_id and d.kind='direct')
        and exists(select 1 from public.chat_members dm where dm.conversation_id=p_conversation_id and dm.profile_id=src.sender_id)
      )
    )
  ) then raise exception 'Reply unavailable'; end if;
  insert into public.chat_messages(id,conversation_id,sender_id,kind,body,reply_to)
    values(p_message_id,p_conversation_id,auth.uid(),'text',trim(p_body),p_reply_to)
    on conflict(id) do nothing;
  if not found then
    select * into v_existing from public.chat_messages where id=p_message_id;
    if v_existing.sender_id is distinct from auth.uid() or v_existing.conversation_id<>p_conversation_id
      or v_existing.kind<>'text' or v_existing.body<>trim(p_body) or v_existing.reply_to is distinct from p_reply_to then
      raise exception 'Message ID unavailable';
    end if;
  end if;
  return p_message_id;
end $$;

create function public.chat_private_reply_context(p_conversation_id uuid,p_message_ids uuid[])
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'messageId',dest.id,
    'label',coalesce(p.full_name,'Unknown sender') || ' · ' || g.title,
    'text',case when src.deleted_at is not null then 'This message was deleted'
      when src.body<>'' then src.body
      when src.kind='image' then 'Photo'
      else coalesce(src.attachment_name,'Document') end
  )),'[]'::jsonb)
  from public.chat_messages dest
  join public.chat_messages src on src.id=dest.reply_to
  join public.chat_conversations g on g.id=src.conversation_id and g.kind='group'
  join public.chat_conversations d on d.id=dest.conversation_id and d.kind='direct'
  left join public.profiles p on p.id=src.sender_id
  where dest.conversation_id=p_conversation_id and dest.id=any(p_message_ids)
    and dest.deleted_at is null and src.sender_id<>dest.sender_id
    and public.chat_can_read(p_conversation_id) and public.chat_can_read(g.id)
    and exists(select 1 from public.chat_members gm where gm.conversation_id=g.id and gm.profile_id=src.sender_id)
    and exists(select 1 from public.chat_members dm where dm.conversation_id=d.id and dm.profile_id=src.sender_id)
    and exists(select 1 from public.chat_members dm where dm.conversation_id=d.id and dm.profile_id=dest.sender_id);
$$;
revoke all on function public.chat_send_message(uuid,text,uuid,uuid) from public,anon;
grant execute on function public.chat_send_message(uuid,text,uuid,uuid) to authenticated;
revoke all on function public.chat_private_reply_context(uuid,uuid[]) from public,anon;
grant execute on function public.chat_private_reply_context(uuid,uuid[]) to authenticated;
commit;
