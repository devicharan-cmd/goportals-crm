-- Allow GoChat group admins to share earlier history with existing members.
-- Skip already shared messages and record a group notice when history is shared.
begin;

create function public.chat_share_existing_member_history(
  p_conversation_id uuid, p_member_id uuid, p_count integer
) returns void language plpgsql security definer set search_path=public as $$
declare
  target public.chat_members%rowtype;
  ids uuid[];
  v_name text;
begin
  if not public.chat_is_admin(p_conversation_id) or p_member_id=auth.uid()
    or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group')
    then raise exception 'Group admin required'; end if;
  if p_count is not null and p_count not in (-1,25,50,100)
    then raise exception 'Invalid history count'; end if;

  perform 1 from public.chat_conversations where id=p_conversation_id for update;
  select * into target from public.chat_members
    where conversation_id=p_conversation_id and profile_id=p_member_id for update;
  if target.profile_id is null then raise exception 'Member unavailable'; end if;
  if target.history_from is null then raise exception 'No additional history available'; end if;

  ids := public.chat_recent_history_ids(p_conversation_id,target.history_from,coalesce(p_count,-1))
    || public.chat_pinned_history_ids(p_conversation_id,target.history_from);
  select coalesce(array_agg(distinct m.id),'{}'::uuid[]) into ids
    from public.chat_messages m where m.id=any(ids)
      and not (m.id=any(target.shared_history_ids))
      and (target.cleared_at is null or m.created_at>=target.cleared_at);
  if cardinality(ids)=0 then raise exception 'No additional history available'; end if;

  update public.chat_members set shared_history_ids=(
    select array_agg(distinct x) from unnest(shared_history_ids || ids) x
  ) where conversation_id=p_conversation_id and profile_id=p_member_id;
  select full_name into v_name from public.profiles where id=p_member_id;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(p_conversation_id,auth.uid(),'system','sent message history to ' || v_name);
  perform public.chat_signal(p_conversation_id,'membership',auth.uid());
end $$;

revoke all on function public.chat_share_existing_member_history(uuid,uuid,integer) from public,anon;
grant execute on function public.chat_share_existing_member_history(uuid,uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
