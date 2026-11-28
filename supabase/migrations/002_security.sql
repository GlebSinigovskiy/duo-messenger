-- =====================================================================
-- 002_security.sql: функции, триггеры, политики RLS, права, realtime
-- Запускать ПОСЛЕ 001_schema.sql. Скрипт можно запускать повторно.
-- =====================================================================

-- Сносим старые политики наших таблиц, чтобы скрипт был перезапускаемым
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---------- Вспомогательные функции ----------
-- security definer: функция читает таблицы в обход RLS, иначе политики зациклились бы
-- сами на себе. Внутри она всё равно проверяет auth.uid(), то есть «кто спрашивает».

create or replace function public.try_uuid(p text) returns uuid
language sql immutable set search_path = ''
as $$
  select case
    when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid
  end
$$;

create or replace function public.is_member(conv uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conv and m.user_id = (select auth.uid())
  )
$$;

create or replace function public.shares_conversation(uid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select uid is not null and (
    uid = (select auth.uid())
    or exists (
      select 1
      from public.conversation_members a
      join public.conversation_members b on b.conversation_id = a.conversation_id
      where a.user_id = (select auth.uid()) and b.user_id = uid
    )
  )
$$;

create or replace function public.can_access_message(msg uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id
    where m.id = msg and cm.user_id = (select auth.uid())
  )
$$;

create or replace function public.can_see_pack(pack uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.sticker_packs p
    where p.id = pack and public.shares_conversation(p.owner_id)
  )
$$;

revoke execute on function
  public.try_uuid(text), public.is_member(uuid), public.shares_conversation(uuid),
  public.can_access_message(uuid), public.can_see_pack(uuid)
from public, anon;
grant execute on function
  public.try_uuid(text), public.is_member(uuid), public.shares_conversation(uuid),
  public.can_access_message(uuid), public.can_see_pack(uuid)
to authenticated;

-- ---------- Профиль создаётся автоматически для каждого нового аккаунта ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Профили для аккаунтов, созданных ДО этого скрипта
insert into public.profiles (id, display_name)
select u.id, split_part(u.email, '@', 1) from auth.users u
on conflict (id) do nothing;

-- ---------- updated_at у профиля ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------- Проверки при отправке сообщения ----------
create or replace function public.messages_before_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Время и служебные поля ставит сервер, подделать их с телефона нельзя
  new.created_at := now();
  new.edited_at := null;
  new.deleted_at := null;

  if new.reply_to is not null and not exists (
    select 1 from public.messages r
    where r.id = new.reply_to and r.conversation_id = new.conversation_id
  ) then
    raise exception 'reply_to должен указывать на сообщение этого же диалога' using errcode = '23514';
  end if;

  if new.type = 'sticker' then
    if new.sticker_id is null or not exists (
      select 1 from public.stickers s where s.id = new.sticker_id and public.can_see_pack(s.pack_id)
    ) then
      raise exception 'Неизвестный или недоступный стикер' using errcode = '23514';
    end if;
    new.body := null;
    new.media_path := null;
  elsif new.type in ('image', 'video', 'voice', 'circle') then
    -- файл обязан лежать в папке «диалог/отправитель/», то есть в своей, а не чужой
    if new.media_path is null
       or new.media_path not like (new.conversation_id::text || '/' || new.sender_id::text || '/%') then
      raise exception 'Файл должен лежать в папке диалога и отправителя' using errcode = '23514';
    end if;
    new.sticker_id := null;
  else
    new.media_path := null;
    new.sticker_id := null;
  end if;

  return new;
end $$;

drop trigger if exists messages_bi on public.messages;
create trigger messages_bi
  before insert on public.messages
  for each row execute function public.messages_before_insert();

-- ---------- Проверки при правке и удалении ----------
-- Удаление «мягкое»: строка остаётся, а содержимое стирается.
create or replace function public.messages_before_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'Сообщение уже удалено' using errcode = '23514';
  end if;

  if new.deleted_at is not null then
    new.deleted_at := now();
    new.body := null;
    new.media_path := null;
    new.media_meta := '{}'::jsonb;
    new.sticker_id := null;
    new.edited_at := old.edited_at;
  elsif new.body is distinct from old.body then
    if old.type <> 'text' then
      raise exception 'Редактировать можно только текстовые сообщения' using errcode = '23514';
    end if;
    new.edited_at := now();
  end if;

  return new;
end $$;

drop trigger if exists messages_bu on public.messages;
create trigger messages_bu
  before update on public.messages
  for each row execute function public.messages_before_update();

-- ---------- Политики RLS ----------
-- profiles: видишь себя и собеседника; менять можно только себя
create policy profiles_select on public.profiles for select to authenticated
  using (public.shares_conversation(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- conversations: видишь только свои диалоги, создавать с телефона нельзя
create policy conversations_select on public.conversations for select to authenticated
  using (public.is_member(id));

-- conversation_members: видишь участников своих диалогов; меняешь только свою строку
create policy members_select on public.conversation_members for select to authenticated
  using (public.is_member(conversation_id));
create policy members_update_own on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- messages: читать могут участники; писать можно только от своего имени в свой диалог;
-- править и удалять можно только свои
create policy messages_select on public.messages for select to authenticated
  using (public.is_member(conversation_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_member(conversation_id));
create policy messages_update_own on public.messages for update to authenticated
  using (sender_id = (select auth.uid())) with check (sender_id = (select auth.uid()));

-- message_reactions: как сообщения, но только свои реакции
create policy reactions_select on public.message_reactions for select to authenticated
  using (public.can_access_message(message_id));
create policy reactions_insert on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_access_message(message_id));
create policy reactions_update_own on public.message_reactions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.can_access_message(message_id));
create policy reactions_delete_own on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- sticker_packs / stickers: видны своему кругу, менять может только владелец
create policy packs_select on public.sticker_packs for select to authenticated
  using (public.shares_conversation(owner_id));
create policy packs_insert on public.sticker_packs for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy packs_update_own on public.sticker_packs for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy packs_delete_own on public.sticker_packs for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy stickers_select on public.stickers for select to authenticated
  using (public.can_see_pack(pack_id));
create policy stickers_insert on public.stickers for insert to authenticated
  with check (exists (select 1 from public.sticker_packs p where p.id = pack_id and p.owner_id = (select auth.uid())));
create policy stickers_update_own on public.stickers for update to authenticated
  using (exists (select 1 from public.sticker_packs p where p.id = pack_id and p.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.sticker_packs p where p.id = pack_id and p.owner_id = (select auth.uid())));
create policy stickers_delete_own on public.stickers for delete to authenticated
  using (exists (select 1 from public.sticker_packs p where p.id = pack_id and p.owner_id = (select auth.uid())));

-- push_subscriptions: каждый видит и меняет только свои подписки
-- (серверная функция отправки читает все подписки через service_role, в обход RLS)
create policy push_select_own on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_insert_own on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy push_update_own on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------- Права на уровне таблиц и колонок (второй замок поверх RLS) ----------
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

grant select on
  public.profiles, public.conversations, public.conversation_members, public.messages,
  public.message_reactions, public.sticker_packs, public.stickers, public.push_subscriptions
to authenticated;

grant update (display_name, avatar_path, status) on public.profiles to authenticated;
grant update (last_read_at, muted) on public.conversation_members to authenticated;

grant insert (id, conversation_id, sender_id, client_id, type, body, media_path, media_meta, sticker_id, reply_to)
  on public.messages to authenticated;
grant update (body, deleted_at) on public.messages to authenticated;

grant insert, delete on public.message_reactions to authenticated;
grant update (emoji) on public.message_reactions to authenticated;

grant insert (id, owner_id, title), update (title), delete on public.sticker_packs to authenticated;
grant insert (id, pack_id, storage_path, emoji, is_animated, sort_order),
      update (emoji, sort_order), delete on public.stickers to authenticated;

grant insert (id, user_id, endpoint, p256dh, auth, user_agent, platform),
      update (p256dh, auth, user_agent, platform), delete on public.push_subscriptions to authenticated;

-- ---------- Realtime: какие таблицы рассылают изменения ----------
do $$
declare t text;
begin
  foreach t in array array['messages', 'message_reactions', 'conversation_members'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- чтобы при удалении реакции приложение знало, к какому сообщению она относилась
alter table public.message_reactions replica identity full;
