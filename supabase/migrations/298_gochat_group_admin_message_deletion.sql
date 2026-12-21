-- Allow group admins to delete a member's message for everyone.
-- Direct chats and regular group members remain limited to their own messages.
begin;

create or replace function public.chat_delete_message(p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_messages m
  set deleted_at=now(), body='', attachment_path=null, attachment_name=null, attachment_type=null
  where m.id=p_message_id and m.deleted_at is null and m.kind<>'system'
    and public.chat_can_read(m.conversation_id)
    and (
      m.sender_id=auth.uid()
      or (
        exists(select 1 from public.chat_conversations c where c.id=m.conversation_id and c.kind='group')
        and public.chat_is_admin(m.conversation_id)
      )
    );
  if not found then raise exception 'Message cannot be deleted'; end if;
end $$;

revoke all on function public.chat_delete_message(uuid) from public, anon;
grant execute on function public.chat_delete_message(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
