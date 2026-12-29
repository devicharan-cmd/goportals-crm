-- Unpin without adding a message to the conversation. Notify participants to refresh pins.
create or replace function public.chat_set_message_pin(p_message_id uuid,p_duration text)
returns void language plpgsql security definer set search_path=public as $$
declare v_chat uuid; v_kind text; v_deleted timestamptz; v_expiry timestamptz; v_notice uuid;
begin
  select conversation_id,kind,deleted_at into v_chat,v_kind,v_deleted
    from public.chat_messages where id=p_message_id;
  if v_chat is null or not public.chat_can_read(v_chat) or v_deleted is not null or v_kind='system'
    or public.chat_message_detail(v_chat,p_message_id) is null
    then raise exception 'Message unavailable'; end if;
  perform 1 from public.chat_conversations where id=v_chat for update;
  if exists(select 1 from public.chat_conversations c where c.id=v_chat and c.kind='group'
    and not c.allow_member_group_settings) and not exists(select 1 from public.chat_members
      where conversation_id=v_chat and profile_id=auth.uid() and is_admin)
    then raise exception 'Only group admins can pin or unpin messages'; end if;
  if p_duration='unpin' then
    delete from public.chat_message_pins where message_id=p_message_id;
    if not found then return; end if;
  else
    if p_duration is null or p_duration not in ('24h','7d','always')
      then raise exception 'Invalid pin duration'; end if;
    v_expiry:=case p_duration when '24h' then now()+interval '24 hours'
      when '7d' then now()+interval '7 days' else null end;
    delete from public.chat_message_pins where conversation_id=v_chat and expires_at<=now();
    insert into public.chat_message_pins(message_id,conversation_id,pinned_by,pinned_at,expires_at)
      values(p_message_id,v_chat,auth.uid(),now(),v_expiry)
      on conflict(message_id) do update set pinned_by=excluded.pinned_by,
        pinned_at=excluded.pinned_at,expires_at=excluded.expires_at;
    delete from public.chat_message_pins where message_id in (
      select message_id from public.chat_message_pins where conversation_id=v_chat
      order by pinned_at desc,message_id desc offset 4);
  end if;
  if p_duration <> 'unpin' then
    insert into public.chat_messages(conversation_id,sender_id,kind,body)
      values(v_chat,auth.uid(),'system','pinned a message') returning id into v_notice;
    perform public.chat_signal(v_chat,'message',auth.uid(),null,null,v_notice);
  else
    perform public.chat_signal(v_chat,'conversation',auth.uid(),null,null,null);
  end if;
end $$;
