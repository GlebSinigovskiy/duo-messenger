-- =====================================================================
-- 004_create_conversation.sql: создаёт единственный диалог между двумя аккаунтами
-- ВАЖНО: замените четыре значения ниже ПРЯМО В SQL EDITOR (не в файле на компьютере)
-- и не отправляйте свои почты на GitHub.
-- Перед запуском оба пользователя должны быть созданы в Authentication -> Users.
-- =====================================================================
do $$
declare
  email_1 text := 'ПОЧТА_ПЕРВОГО_ПОЛЬЗОВАТЕЛЯ';
  name_1  text := 'ИМЯ_ПЕРВОГО';
  email_2 text := 'ПОЧТА_ВТОРОГО_ПОЛЬЗОВАТЕЛЯ';
  name_2  text := 'ИМЯ_ВТОРОГО';
  u1 uuid;
  u2 uuid;
  c  uuid;
begin
  if exists (select 1 from public.conversations) then
    raise exception 'Диалог уже создан, повторно создавать не нужно';
  end if;

  select id into u1 from auth.users where lower(email) = lower(email_1);
  select id into u2 from auth.users where lower(email) = lower(email_2);

  if u1 is null then raise exception 'Не найден пользователь с почтой: %', email_1; end if;
  if u2 is null then raise exception 'Не найден пользователь с почтой: %', email_2; end if;
  if u1 = u2 then raise exception 'Нужны два разных пользователя'; end if;

  update public.profiles set display_name = name_1 where id = u1;
  update public.profiles set display_name = name_2 where id = u2;

  insert into public.conversations default values returning id into c;
  insert into public.conversation_members (conversation_id, user_id) values (c, u1), (c, u2);

  raise notice 'Готово. Диалог создан: %', c;
end $$;

-- Проверка: должны вернуться две строки с вашими именами
select p.display_name, cm.conversation_id
from public.conversation_members cm
join public.profiles p on p.id = cm.user_id;
