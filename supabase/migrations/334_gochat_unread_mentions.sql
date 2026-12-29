-- Mention navigation uses the same visibility and read boundary as the inbox.
begin;

create function public.chat_unread_mention_rows(p_conversation_id uuid default null)
returns table(conversation_id uuid, message_id uuid, created_at timestamptz)
language sql stable security definer set search_path=public as $$
  select m.conversation_id,m.id,m.created_at
  from public.chat_members mine
  join public.chat_conversations c on c.id=mine.conversation_id and c.kind='group'
  join public.chat_messages m on m.conversation_id=c.id
  where mine.profile_id=auth.uid()
    and (p_conversation_id is null or c.id=p_conversation_id)
    and public.chat_can_read(c.id) and public.chat_message_visible(m.id)
    and m.sender_id is distinct from auth.uid() and m.kind<>'system' and m.deleted_at is null
    and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))
    and (exists(select 1 from jsonb_array_elements(m.mentions) x
      where x->>'id'=auth.uid()::text or (x->>'id' is null and x->>'label'='all'))
      or exists(select 1 from public.chat_messages parent
        where parent.id=m.reply_to and parent.conversation_id=c.id and parent.sender_id=auth.uid()))
  order by m.created_at,m.id;
$$;

create function public.chat_unread_mention_counts()
returns table(conversation_id uuid, count bigint)
language sql stable security definer set search_path=public as $$
  select r.conversation_id,count(*) from public.chat_unread_mention_rows() r group by r.conversation_id;
$$;

revoke all on function public.chat_unread_mention_rows(uuid),public.chat_unread_mention_counts() from public,anon;
grant execute on function public.chat_unread_mention_rows(uuid),public.chat_unread_mention_counts() to authenticated;
notify pgrst,'reload schema';
commit;
