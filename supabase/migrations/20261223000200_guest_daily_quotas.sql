-- Misafir kotaları: Türkiye saatine göre takvim günü başına 1 anı, 1 özel gün, 1 hayal.
-- Geleceğe mektup kotası mevcut davranışla hesap başına 1 olarak korunur.
create or replace function public.enforce_guest_content_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  guest boolean;
  existing_count integer;
  maximum_count integer;
  day_start timestamptz := date_trunc('day', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul';
begin
  guest := coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true';
  if not guest then return new; end if;

  if tg_table_name = 'memories' then
    maximum_count := 1;
    select count(*) into existing_count from public.memories
    where owner_id = new.owner_id and created_at >= day_start;
  elsif tg_table_name = 'special_dates' then
    maximum_count := 1;
    select count(*) into existing_count from public.special_dates
    where owner_id = new.owner_id and created_at >= day_start;
  elsif tg_table_name = 'dreams' then
    maximum_count := 1;
    select count(*) into existing_count from public.dreams
    where owner_id = new.owner_id and created_at >= day_start;
  elsif tg_table_name = 'future_letter_index' then
    maximum_count := 1;
    select count(*) into existing_count from public.future_letter_index where owner_id = new.owner_id;
  elsif tg_table_name = 'future_letters' then
    maximum_count := 1;
    select count(*) into existing_count from public.future_letters where owner_id = new.owner_id;
  else
    raise exception 'Guest quota is not configured for this content type.';
  end if;

  if existing_count >= maximum_count then
    raise exception 'Bugünkü misafir hakkını kullandın. Yarın yeniden ekleyebilirsin.';
  end if;
  return new;
end;
$$;

-- Açık salon: misafirler günde 10 mesaj gönderebilir; hızlı spam koruması da sürer.
create or replace function public.prepare_chat_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_count integer;
  daily_count integer;
  profile_name text;
  day_start timestamptz := date_trunc('day', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul';
begin
  select p.display_name into profile_name
  from public.profiles p where p.id = new.sender_id;
  new.sender_display_name := left(coalesce(nullif(trim(profile_name), ''), 'Misafir'), 60);

  select count(*) into recent_count from public.chat_messages m
  where m.sender_id = new.sender_id and m.created_at > now() - interval '10 seconds';
  if coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    if recent_count >= 3 then
      raise exception 'Çok hızlı mesaj gönderiyorsun. Biraz bekleyip yeniden dene.';
    end if;
    select count(*) into daily_count from public.chat_messages m
    where m.sender_id = new.sender_id and m.created_at >= day_start;
    if daily_count >= 10 then
      raise exception 'Açık salon için günlük 10 mesaj hakkını kullandın. Yarın yeniden katılabilirsin.';
    end if;
  elsif recent_count >= 4 then
    raise exception 'Çok hızlı mesaj gönderiyorsun. Biraz bekleyip yeniden dene.';
  end if;
  return new;
end;
$$;

-- Topluluk: misafirler Türkiye saatine göre günde en fazla 2 açık gönderi yayımlar.
create or replace function public.limit_community_post_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_count integer;
  day_start timestamptz := date_trunc('day', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul';
begin
  if coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    select count(*) into recent_count from public.community_posts p
    where p.author_id = new.author_id and p.created_at >= day_start;
    if recent_count >= 2 then
      raise exception 'Misafirler günde en fazla iki herkese açık gönderi yayımlayabilir.';
    end if;
  else
    select count(*) into recent_count from public.community_posts p
    where p.author_id = new.author_id and p.created_at > now() - interval '1 minute';
    if recent_count >= 2 then
      raise exception 'Biraz beklemeden yeni bir paylaşım yapamazsın.';
    end if;
  end if;
  return new;
end;
$$;
