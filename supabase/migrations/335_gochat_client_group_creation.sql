begin;

create or replace function public.chat_create_group(p_title text, p_client_id uuid, p_member_ids uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me public.profiles%rowtype; v_id uuid; v_member uuid;
begin
  select * into v_me from public.profiles where id = auth.uid() and status = 'active';
  if v_me.id is null or length(trim(p_title)) not between 1 and 100 then raise exception 'Invalid group'; end if;
  if p_client_id is null then
    if v_me.role = 'client' or (v_me.role not in ('super_admin','manager','team_lead') and lower(coalesce(v_me.job_title,'')) not in ('hr','human resources')) then raise exception 'Cannot create staff group'; end if;
  elsif v_me.role='client' then
    if not exists(select 1 from public.clients where id=p_client_id and owner_id=v_me.id and status='active') then raise exception 'Cannot create client group'; end if;
  elsif v_me.role not in ('super_admin','manager') and not exists (select 1 from public.client_pocs where client_id = p_client_id and profile_id = v_me.id) then
    raise exception 'Cannot create client group';
  end if;
  if p_client_id is not null and not public.chat_can_message_client(p_client_id, v_me.id) then raise exception 'Client unavailable'; end if;
  foreach v_member in array coalesce(p_member_ids, array[]::uuid[]) loop
    if v_member <> v_me.id and not exists (select 1 from public.profiles where id = v_member and status = 'active' and (p_client_id is null and role <> 'client' or p_client_id is not null and public.chat_can_message_client(p_client_id, v_member))) then
      raise exception 'Member unavailable';
    end if;
  end loop;
  insert into public.chat_conversations(kind,audience,client_id,title,created_by)
    values ('group',case when p_client_id is null then 'staff' else 'client' end,p_client_id,trim(p_title),v_me.id) returning id into v_id;
  insert into public.chat_members(conversation_id,profile_id,is_admin) values(v_id,v_me.id,true);
  insert into public.chat_members(conversation_id,profile_id)
    select v_id, x from unnest(coalesce(p_member_ids,array[]::uuid[])) x where x <> v_me.id on conflict do nothing;
  insert into public.chat_messages(conversation_id,sender_id,kind,body) values(v_id,v_me.id,'system','created the group');
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    select v_id,v_me.id,'system','added ' || p.full_name from public.chat_members m join public.profiles p on p.id=m.profile_id
    where m.conversation_id=v_id and m.profile_id<>v_me.id;
  return v_id;
end $$;

create or replace function public.chat_group_directory(p_client_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_message_client(p_client_id,auth.uid())
    and exists(select 1 from public.profiles p where p.id=auth.uid() and ((p.role='client' and exists(select 1 from public.clients c where c.id=p_client_id and c.owner_id=p.id and c.status='active')) or p.role in ('super_admin','manager')
      or exists(select 1 from public.client_pocs x where x.client_id=p_client_id and x.profile_id=p.id)))
  then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'role',p.role,'avatar',p.avatar_url,'clientId',p_client_id) order by p.full_name),'[]'::jsonb)
    from public.profiles p where p.id<>auth.uid() and p.status='active' and public.chat_can_message_client(p_client_id,p.id))
  else '[]'::jsonb end;
$$;

create or replace function public.chat_creatable_clients()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.company_name,'imagePath',c.company_profile_image_path) order by c.company_name),'[]'::jsonb)
  from public.clients c join public.profiles me on me.id=auth.uid() and me.status='active'
  where c.status='active' and (
    (me.role='client' and c.owner_id=me.id)
    or (me.role<>'client' and (me.role in ('super_admin','manager') or exists(select 1 from public.client_pocs x where x.client_id=c.id and x.profile_id=me.id)))
  );
$$;
notify pgrst,'reload schema';
commit;
