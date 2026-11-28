-- =====================================================================
-- 001_schema.sql: таблицы мессенджера
-- Запускать в Supabase: SQL Editor -> New query -> вставить -> Run
-- =====================================================================

-- Профили: по одному на каждый аккаунт из Authentication -> Users
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  avatar_path  text,                                   -- путь файла в бакете avatars
  status       text not null default '' check (char_length(status) <= 140),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Диалоги (у нас будет один, но структура допускает больше)
create table public.conversations (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

-- Участники диалога. last_read_at нужен для статуса «прочитано»:
-- сообщение прочитано, если его created_at <= last_read_at собеседника.
create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  joined_at       timestamptz not null default now(),
  last_read_at    timestamptz not null default now(),
  muted           boolean not null default false,      -- true = не слать push из этого диалога
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

-- Наборы стикеров и сами стикеры (картинки лежат в бакете stickers)
create table public.sticker_packs (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 60),
  created_at timestamptz not null default now()
);

create table public.stickers (
  id           uuid primary key default gen_random_uuid(),
  pack_id      uuid not null references public.sticker_packs (id) on delete cascade,
  storage_path text not null,
  emoji        text,
  is_animated  boolean not null default false,         -- задел под анимированные стикеры
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);
create index stickers_pack_idx on public.stickers (pack_id, sort_order);

-- Сообщения
create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  client_id       uuid,                                -- id, который придумало приложение: защита от дублей при повторной отправке
  type            text not null check (type in ('text', 'image', 'video', 'voice', 'circle', 'sticker')),
  body            text check (body is null or char_length(body) <= 4000),
  media_path      text,                                -- путь файла в бакете chat-media
  media_meta      jsonb not null default '{}'::jsonb,  -- длительность, размеры, волна звука и т.п.
  sticker_id      uuid references public.stickers (id) on delete set null,
  reply_to        uuid references public.messages (id) on delete set null,
  created_at      timestamptz not null default now(),
  edited_at       timestamptz,
  deleted_at      timestamptz,
  constraint messages_content_check check (
    deleted_at is not null
    or (type = 'text' and body is not null and char_length(btrim(body)) > 0)
    or (type = 'sticker')
    or (type in ('image', 'video', 'voice', 'circle') and media_path is not null)
  )
);
create index messages_conversation_created_idx on public.messages (conversation_id, created_at desc);
create unique index messages_client_id_uidx on public.messages (sender_id, client_id) where client_id is not null;
create index messages_reply_to_idx on public.messages (reply_to) where reply_to is not null;

-- Реакции: одна реакция от одного человека на одно сообщение
create table public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  emoji      text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

-- Подписки на push (по одной на каждое устройство)
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  platform   text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- Включаем RLS сразу. Пока политик нет, доступ закрыт полностью.
alter table public.profiles             enable row level security;
alter table public.conversations        enable row level security;
alter table public.conversation_members enable row level security;
alter table public.sticker_packs        enable row level security;
alter table public.stickers             enable row level security;
alter table public.messages             enable row level security;
alter table public.message_reactions    enable row level security;
alter table public.push_subscriptions   enable row level security;
