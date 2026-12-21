-- Message deletion is limited to the sender for every role, including group admins.
-- This also restores the rule if the earlier version of migration 298 was applied.
begin;

create or replace function public.chat_delete_message(p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_messages
  set deleted_at=now(), body='', attachment_path=null, attachment_name=null, attachment_type=null
  where id=p_message_id and sender_id=auth.uid() and deleted_at is null and kind<>'system'
    and public.chat_can_read(conversation_id);
  if not found then raise exception 'Message cannot be deleted'; end if;
end $$;

revoke all on function public.chat_delete_message(uuid) from public, anon;
grant execute on function public.chat_delete_message(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
