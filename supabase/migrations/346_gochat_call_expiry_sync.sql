create or replace function public.chat_call_snapshot()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'conversationId', c.conversation_id, 'callerId', c.caller_id,
    'kind', (select kind from public.chat_conversations where id=c.conversation_id),
    'title', (select title from public.chat_conversations where id=c.conversation_id),
    'transport', c.transport, 'mediaType', c.media_type, 'status', c.status, 'createdAt', c.created_at, 'expiresAt', c.expires_at, 'serverNow', now(),
    'startedAt', c.started_at, 'endedAt', c.ended_at, 'endReason', c.end_reason,
    'participants', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.profile_id, 'name', pr.full_name, 'avatar', pr.avatar_url,
      'status', p.status, 'joinedAt', p.joined_at) order by p.invited_at, p.profile_id), '[]'::jsonb)
      from public.chat_call_participants p join public.profiles pr on pr.id=p.profile_id where p.call_id=c.id)
  ) order by c.created_at desc), '[]'::jsonb)
  from public.chat_calls c join public.chat_call_participants mine on mine.call_id=c.id and mine.profile_id=auth.uid()
  where (public.chat_can_read(c.conversation_id) or public.chat_call_can_view(c.id)) and c.created_at > now() - interval '7 days'
    and (c.status <> 'ended' or c.ended_at > now() - interval '1 day');
$$;
