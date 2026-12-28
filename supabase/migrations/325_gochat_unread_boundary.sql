-- Capture the first unread message before the read cursor advances.
begin;
create function public.chat_unread_boundary(p_conversation_id uuid)
returns table(first_id uuid, unread_count bigint)
language sql stable security definer set search_path=public as $$
  with unread as (
    select m.id,m.created_at from public.chat_messages m
    join public.chat_members mine on mine.conversation_id=m.conversation_id and mine.profile_id=auth.uid()
    where m.conversation_id=p_conversation_id and public.chat_can_read(p_conversation_id)
      and public.chat_message_visible(m.id) and m.sender_id is distinct from auth.uid()
      and m.kind<>'system' and m.deleted_at is null
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))
  ) select (select id from unread order by created_at,id limit 1),count(*) from unread;
$$;
revoke all on function public.chat_unread_boundary(uuid) from public,anon;
grant execute on function public.chat_unread_boundary(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
