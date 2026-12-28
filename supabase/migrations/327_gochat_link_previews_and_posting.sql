-- GoChat link preview preferences and group posting permissions.
begin;

alter table public.chat_messages add column link_preview_disabled boolean not null default false;
alter table public.chat_conversations add column allow_member_messages boolean not null default true;

create or replace function public.chat_mention_fields(p_id uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('mentions',case when deleted_at is null then mentions else '[]'::jsonb end,
    'linkPreviewDisabled',link_preview_disabled)
  from public.chat_messages where id=p_id and public.chat_message_visible(id);
$$;

create function public.chat_send_text_preview(p_conversation_id uuid,p_body text,p_reply_to uuid,
  p_message_id uuid,p_mentions jsonb,p_preview_disabled boolean)
returns uuid language plpgsql security definer set search_path=public as $$
declare result uuid; existing boolean;
begin
  select link_preview_disabled into existing from public.chat_messages
    where id=p_message_id and sender_id=auth.uid() and conversation_id=p_conversation_id;
  result := public.chat_send_with_mentions(p_conversation_id,p_body,p_reply_to,p_message_id,p_mentions);
  if existing is null then
    update public.chat_messages set link_preview_disabled=coalesce(p_preview_disabled,false) where id=result;
  elsif existing is distinct from coalesce(p_preview_disabled,false) then
    raise exception 'Message ID unavailable';
  end if;
  return result;
end $$;

create function public.chat_edit_text_preview(p_message_id uuid,p_body text,p_mentions jsonb,p_preview_disabled boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform public.chat_edit_with_mentions(p_message_id,p_body,p_mentions);
  update public.chat_messages set link_preview_disabled=coalesce(p_preview_disabled,false)
    where id=p_message_id and sender_id=auth.uid();
end $$;

create function public.chat_copy_link_preview_preference() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.forwarded_from is not null then
    select link_preview_disabled into new.link_preview_disabled from public.chat_messages where id=new.forwarded_from;
    new.link_preview_disabled := coalesce(new.link_preview_disabled,false);
  end if;
  return new;
end $$;
create trigger chat_copy_link_preview_preference before insert on public.chat_messages
  for each row execute function public.chat_copy_link_preview_preference();

create function public.chat_group_posting_permission(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select allow_member_messages from public.chat_conversations
  where id=p_conversation_id and kind='group' and public.chat_can_read(id);
$$;

create function public.chat_set_group_posting_permission(p_conversation_id uuid,p_allowed boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_allowed is null or not public.chat_can_read(p_conversation_id)
    or not public.chat_is_admin(p_conversation_id)
    or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group')
    then raise exception 'Only group admins can change posting permissions'; end if;
  update public.chat_conversations set allow_member_messages=p_allowed where id=p_conversation_id;
  perform public.chat_signal(p_conversation_id,'conversation',auth.uid());
end $$;

create function public.chat_check_group_posting() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.kind <> 'system' and exists(select 1 from public.chat_conversations
    where id=new.conversation_id and kind='group' and not allow_member_messages)
    and not public.chat_is_admin(new.conversation_id)
    then raise exception 'Only group admins can send messages'; end if;
  return new;
end $$;
create trigger chat_check_group_posting before insert on public.chat_messages
  for each row execute function public.chat_check_group_posting();

revoke all on function public.chat_send_text_preview(uuid,text,uuid,uuid,jsonb,boolean),
  public.chat_edit_text_preview(uuid,text,jsonb,boolean),public.chat_copy_link_preview_preference(),
  public.chat_group_posting_permission(uuid),public.chat_set_group_posting_permission(uuid,boolean),
  public.chat_check_group_posting() from public,anon;
grant execute on function public.chat_send_text_preview(uuid,text,uuid,uuid,jsonb,boolean),
  public.chat_edit_text_preview(uuid,text,jsonb,boolean),
  public.chat_group_posting_permission(uuid),public.chat_set_group_posting_permission(uuid,boolean) to authenticated;
commit;
