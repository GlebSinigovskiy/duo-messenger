-- =====================================================================
-- 007_push_triggers.sql: база сама зовёт функцию send-push при новом сообщении и «любви»
-- ВАЖНО: замените ПРЯМО В SQL EDITOR слово ЗАМЕНИТЕ_НА_СЕКРЕТ на ваш секрет
-- (длинная случайная строка). Тот же секрет нужно сохранить в Edge Functions -> Secrets
-- под именем WEBHOOK_SECRET. Файл на компьютере с вашим секретом не сохраняйте.
-- =====================================================================
create extension if not exists pg_net;

create or replace function public.notify_push() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  begin
    perform net.http_post(
      url := 'https://rbvgprqamodthezqqblk.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', 'ЗАМЕНИТЕ_НА_СЕКРЕТ'),
      body := jsonb_build_object('table', TG_TABLE_NAME, 'record', to_jsonb(new)),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- ошибка push никогда не должна ломать отправку сообщения
  end;
  return new;
end $$;

revoke execute on function public.notify_push() from public, anon, authenticated;

drop trigger if exists messages_push on public.messages;
create trigger messages_push after insert on public.messages
  for each row when (new.deleted_at is null) execute function public.notify_push();

drop trigger if exists love_push on public.love_events;
create trigger love_push after insert on public.love_events
  for each row execute function public.notify_push();
