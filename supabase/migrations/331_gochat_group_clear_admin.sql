-- Restrict clearing a group chat for the caller to current group admins.
-- This updates only the caller's cleared timestamp, never group messages.
begin;
create or replace function public.chat_set_preference(p_conversation_id uuid,p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_action not in ('pin','unpin','mute','unmute','clear') then raise exception 'Invalid action'; end if;
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  if p_action='clear' and exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group')
    and not public.chat_is_admin(p_conversation_id) then raise exception 'Group admin required'; end if;
  update public.chat_members set
    pinned_at=case when p_action='pin' then now() when p_action='unpin' then null else pinned_at end,
    muted_until=case when p_action='mute' then now()+interval '8 hours' when p_action='unmute' then null else muted_until end,
    cleared_at=case when p_action='clear' then now() else cleared_at end
  where conversation_id=p_conversation_id and profile_id=auth.uid();
end $$;
notify pgrst,'reload schema';
commit;
