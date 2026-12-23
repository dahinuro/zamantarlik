-- Zamantarlık initial secure data model
-- Run once in Supabase Dashboard -> SQL Editor.
-- Never place a Supabase secret/service_role key in browser code.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

do $$ begin
  create type public.content_visibility as enum ('private','selected','members','public');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.app_role as enum ('admin','moderator','member');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text not null default 'Zamantarlık üyesi',
  bio text not null default '',
  avatar_path text,
  visibility public.content_visibility not null default 'members',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_length check (username is null or char_length(username) between 3 and 24),
  constraint profiles_username_format check (username is null or username ~ '^[a-z0-9_]{3,24}
  constraint profiles_bio_length check (char_length(bio) <= 280)
);
create index if not exists profiles_visibility_name_idx on public.profiles(visibility, lower(display_name));

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key (user_id, role)
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 12000),
  memory_date date not null default current_date,
  visibility public.content_visibility not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memories_owner_date_idx on public.memories(owner_id, memory_date desc);
create index if not exists memories_visibility_date_idx on public.memories(visibility, memory_date desc);

create table if not exists public.special_dates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  note text not null default '' check (char_length(note) <= 3000),
  event_date date not null,
  visibility public.content_visibility not null default 'private',
  created_at timestamptz not null default now()
);
create index if not exists special_dates_owner_date_idx on public.special_dates(owner_id, event_date);

create table if not exists public.dreams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  note text not null default '' check (char_length(note) <= 5000),
  target_date date,
  completed_at timestamptz,
  visibility public.content_visibility not null default 'private',
  created_at timestamptz not null default now()
);
create index if not exists dreams_owner_idx on public.dreams(owner_id, created_at desc);

-- A future letter is always private; it is not covered by public-content policies.
create table if not exists public.future_letters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 20000),
  open_at timestamptz not null,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  constraint future_letters_open_after_creation check (open_at > created_at)
);
create index if not exists future_letters_owner_open_idx on public.future_letters(owner_id, open_at);

-- Capsule metadata is visible to its owner; letter body remains in future_letters
-- and is not readable until its opening timestamp.
create table if not exists public.future_letter_index (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  open_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint future_letter_index_open_after_creation check (open_at > created_at)
);
create index if not exists future_letter_index_owner_idx on public.future_letter_index(owner_id, open_at);



-- Explicit grants for items shared with selected people.
create table if not exists public.content_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  grantee_id uuid not null references auth.users(id) on delete cascade,
  content_type text not null check (content_type in ('memory','special_date','dream')),
  content_id uuid not null,
  created_at timestamptz not null default now(),
  unique(owner_id, grantee_id, content_type, content_id),
  check (owner_id <> grantee_id)
);
create index if not exists content_shares_grantee_idx on public.content_shares(grantee_id, content_type, content_id);
create index if not exists content_shares_owner_idx on public.content_shares(owner_id);

create or replace function public.validate_content_share_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actual_owner uuid;
begin
  if new.content_type = 'memory' then
    select owner_id into actual_owner from public.memories where id = new.content_id;
  elsif new.content_type = 'special_date' then
    select owner_id into actual_owner from public.special_dates where id = new.content_id;
  elsif new.content_type = 'dream' then
    select owner_id into actual_owner from public.dreams where id = new.content_id;
  end if;
  if actual_owner is null or actual_owner <> new.owner_id then
    raise exception 'Only the content owner can share this item.';
  end if;
  return new;
end;
$$;
drop trigger if exists validate_zamantarlik_content_share_owner on public.content_shares;
create trigger validate_zamantarlik_content_share_owner
before insert or update on public.content_shares
for each row execute procedure public.validate_content_share_owner();


create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  is_hidden boolean not null default false
);
create index if not exists community_posts_created_idx on public.community_posts(created_at desc) where is_hidden = false;

create or replace function public.limit_community_post_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare recent_count integer;
begin
  select count(*) into recent_count
  from public.community_posts p
  where p.author_id = new.author_id
    and p.created_at > now() - interval '1 minute';
  if recent_count >= 2 then
    raise exception 'Biraz beklemeden yeni bir paylaşım yapamazsın.';
  end if;
  return new;
end;
$$;
drop trigger if exists limit_zamantarlik_community_posts on public.community_posts;
create trigger limit_zamantarlik_community_posts
before insert on public.community_posts
for each row execute procedure public.limit_community_post_rate();


create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  room_type text not null check (room_type in ('public','group','direct')),
  title text not null check (char_length(title) between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_room_members (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  member_role text not null default 'member' check (member_role in ('owner','moderator','member')),
  primary key (room_id, user_id)
);
create index if not exists chat_room_members_user_idx on public.chat_room_members(user_id, room_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_display_name text not null default 'Misafir' check (char_length(sender_display_name) between 1 and 60),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
alter table public.chat_messages add column if not exists sender_display_name text not null default 'Misafir';
create index if not exists chat_messages_room_date_idx on public.chat_messages(room_id, created_at desc);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('profile','memory','community_post','chat_message')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz
);
create index if not exists content_reports_status_idx on public.content_reports(status, created_at desc);

-- Helper functions are kept out of the exposed public API schema.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function private.is_room_member(_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.chat_room_members
    where room_id = _room_id and user_id = (select auth.uid())
  );
$$;

grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_room_member(uuid) to anon, authenticated;

-- Automatically create a safe, private profile for every new auth identity.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen_name text;
begin
  chosen_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, 'misafir'), '@', 1), ''),
    'Misafir'
  );

  insert into public.profiles (id, display_name)
  values (new.id, left(chosen_name, 60))
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_zamantarlik on auth.users;
create trigger on_auth_user_created_zamantarlik
  after insert on auth.users
  for each row execute procedure public.handle_new_user();


create or replace function private.can_moderate()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role in ('admin','moderator')
  );
$$;
grant execute on function private.can_moderate() to anon, authenticated;

create or replace function public.prepare_chat_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_count integer;
  profile_name text;
begin
  select p.display_name into profile_name
  from public.profiles p where p.id = new.sender_id;

  new.sender_display_name := left(coalesce(nullif(trim(profile_name), ''), 'Misafir'), 60);

  select count(*) into recent_count
  from public.chat_messages m
  where m.sender_id = new.sender_id
    and m.created_at > now() - interval '10 seconds';

  if recent_count >= 4 then
    raise exception 'Çok hızlı mesaj gönderiyorsun. Biraz bekleyip yeniden dene.';
  end if;

  return new;
end;
$$;

drop trigger if exists prepare_zamantarlik_chat_message on public.chat_messages;
create trigger prepare_zamantarlik_chat_message
before insert on public.chat_messages
for each row execute procedure public.prepare_chat_message();

-- Enable RLS on every user-facing table.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.memories enable row level security;
alter table public.special_dates enable row level security;
alter table public.dreams enable row level security;
alter table public.future_letters enable row level security;
alter table public.future_letter_index enable row level security;
alter table public.content_shares enable row level security;
alter table public.community_posts enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.chat_room_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.content_reports enable row level security;

-- Profile visibility is opt-in. Public fields only; never store email in this table.
drop policy if exists "profiles readable by owner or selected audience" on public.profiles;
create policy "profiles readable by owner or selected audience"
on public.profiles for select to anon, authenticated
using (
  id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
);
drop policy if exists "profile owner updates own profile" on public.profiles;
create policy "profile owner updates own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

drop policy if exists "users can read own role assignments" on public.user_roles;
create policy "users can read own role assignments"
on public.user_roles for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

-- Memories: owner can do everything; other viewers only see explicitly allowed rows.
drop policy if exists "memories visible by chosen audience" on public.memories;
create policy "memories visible by chosen audience"
on public.memories for select to anon, authenticated
using (
  owner_id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
  or (visibility = 'selected' and exists (
    select 1 from public.content_shares s
    where s.content_type = 'memory' and s.content_id = memories.id and s.owner_id = memories.owner_id and s.grantee_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false'
  ))
);
drop policy if exists "owners create memories" on public.memories;
create policy "owners create memories" on public.memories for insert to authenticated
with check (owner_id = (select auth.uid()));
drop policy if exists "owners update memories" on public.memories;
create policy "owners update memories" on public.memories for update to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists "owners delete memories" on public.memories;
create policy "owners delete memories" on public.memories for delete to authenticated
using (owner_id = (select auth.uid()));

-- Special dates.
drop policy if exists "special dates visible by chosen audience" on public.special_dates;
create policy "special dates visible by chosen audience"
on public.special_dates for select to anon, authenticated
using (
  owner_id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
  or (visibility = 'selected' and exists (
    select 1 from public.content_shares s
    where s.content_type = 'special_date' and s.content_id = special_dates.id and s.owner_id = special_dates.owner_id and s.grantee_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false'
  ))
);
drop policy if exists "owners manage special dates" on public.special_dates;
create policy "owners manage special dates"
on public.special_dates for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

-- Dreams.
drop policy if exists "dreams visible by chosen audience" on public.dreams;
create policy "dreams visible by chosen audience"
on public.dreams for select to anon, authenticated
using (
  owner_id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
  or (visibility = 'selected' and exists (
    select 1 from public.content_shares s
    where s.content_type = 'dream' and s.content_id = dreams.id and s.owner_id = dreams.owner_id and s.grantee_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false'
  ))
);
drop policy if exists "owners manage dreams" on public.dreams;
create policy "owners manage dreams" on public.dreams for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

-- Future letters are strictly private until an explicit future-letter delivery design exists.
drop policy if exists "future letters are private to owner" on public.future_letters;
drop policy if exists "future letter bodies open only after due date" on public.future_letters;
create policy "future letter bodies open only after due date"
on public.future_letters for select to authenticated
using (owner_id = (select auth.uid()) and open_at <= now());
drop policy if exists "owners create future letter bodies" on public.future_letters;
create policy "owners create future letter bodies" on public.future_letters for insert to authenticated
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners edit unopened future letter bodies" on public.future_letters;
create policy "owners edit unopened future letter bodies" on public.future_letters for update to authenticated
using (owner_id = (select auth.uid()) and open_at > now())
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners delete future letter bodies" on public.future_letters;
create policy "owners delete future letter bodies" on public.future_letters for delete to authenticated
using (owner_id = (select auth.uid()));

drop policy if exists "owners read future letter index" on public.future_letter_index;
create policy "owners read future letter index" on public.future_letter_index for select to authenticated
using (owner_id = (select auth.uid()));
drop policy if exists "owners create future letter index" on public.future_letter_index;
create policy "owners create future letter index" on public.future_letter_index for insert to authenticated
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners update future letter index" on public.future_letter_index;
create policy "owners update future letter index" on public.future_letter_index for update to authenticated
using (owner_id = (select auth.uid()) and open_at > now())
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners delete future letter index" on public.future_letter_index;
create policy "owners delete future letter index" on public.future_letter_index for delete to authenticated
using (owner_id = (select auth.uid()));

-- Explicit sharing grants.
drop policy if exists "share grants visible to owner or recipient" on public.content_shares;
create policy "share grants visible to owner or recipient"
on public.content_shares for select to authenticated
using (owner_id = (select auth.uid()) or grantee_id = (select auth.uid()));
drop policy if exists "owners create share grants" on public.content_shares;
create policy "owners create share grants" on public.content_shares for insert to authenticated
with check (owner_id = (select auth.uid()));
drop policy if exists "owners revoke share grants" on public.content_shares;
create policy "owners revoke share grants" on public.content_shares for delete to authenticated
using (owner_id = (select auth.uid()));

-- Public community posts are visible to all visitors. Publishing still requires a temporary or permanent identity.
drop policy if exists "visible community posts are public" on public.community_posts;
create policy "visible community posts are public"
on public.community_posts for select to anon, authenticated
using (is_hidden = false or author_id = (select auth.uid()) or (select private.can_moderate()));
drop policy if exists "identified users publish community posts" on public.community_posts;
create policy "identified users publish community posts" on public.community_posts for insert to authenticated
with check (author_id = (select auth.uid()));

drop policy if exists "moderators update community posts" on public.community_posts;
create policy "moderators update community posts"
on public.community_posts for update to authenticated
using ((select private.can_moderate()))
with check ((select private.can_moderate()));
drop policy if exists "authors update their own posts" on public.community_posts;
create policy "authors update their own posts" on public.community_posts for update to authenticated
using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists "authors or moderators remove posts" on public.community_posts;
create policy "authors or moderators remove posts" on public.community_posts for delete to authenticated
using (author_id = (select auth.uid()) or (select private.can_moderate()));


-- Admin-only directory function. It exposes only account-management fields and never content.
create or replace function public.admin_user_directory(search_text text default null)
returns table (
  user_id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  assigned_role text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Admin role required.';
  end if;
  return query
    select u.id,
           u.email::text,
           coalesce(p.display_name, 'Misafir')::text,
           u.created_at,
           coalesce((
             select ur.role::text from public.user_roles ur
             where ur.user_id = u.id
             order by case ur.role when 'admin' then 1 when 'moderator' then 2 else 3 end
             limit 1
           ), 'member')::text
    from auth.users u
    left join public.profiles p on p.id = u.id
    where search_text is null
       or trim(search_text) = ''
       or lower(coalesce(u.email, '')) like '%' || lower(trim(search_text)) || '%'
       or lower(coalesce(p.display_name, '')) like '%' || lower(trim(search_text)) || '%'
       or u.id::text = trim(search_text)
    order by u.created_at desc
    limit 100;
end;
$$;
grant execute on function public.admin_user_directory(text) to authenticated;

create or replace function public.admin_set_user_role(target_user_id uuid, new_role public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_count integer;
begin
  if not private.is_admin() then
    raise exception 'Admin role required.';
  end if;
  if target_user_id is null then
    raise exception 'User ID is required.';
  end if;
  if target_user_id = (select auth.uid()) and new_role <> 'admin' then
    raise exception 'You cannot remove your own last admin access here.';
  end if;
  if new_role <> 'admin' then
    select count(*) into admin_count from public.user_roles where role = 'admin';
    if exists (select 1 from public.user_roles where user_id = target_user_id and role = 'admin')
       and admin_count <= 1 then
      raise exception 'The last administrator cannot be demoted.';
    end if;
  end if;
  delete from public.user_roles where user_id = target_user_id;
  insert into public.user_roles(user_id, role, granted_by)
  values (target_user_id, new_role, (select auth.uid()));
end;
$$;
grant execute on function public.admin_set_user_role(uuid, public.app_role) to authenticated;

-- Member search returns only members who allow member-level profile discovery.
create or replace function public.search_members(search_text text default null)
returns table (
  user_id uuid,
  username text,
  display_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $
begin
  if (select auth.uid()) is null
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'A permanent member account is required.';
  end if;

  return query
    select p.id, p.username, p.display_name
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.is_anonymous = false
      and p.id <> (select auth.uid())
      and p.visibility in ('members','public')
      and (
        search_text is null or trim(search_text) = ''
        or lower(coalesce(p.username,'')) like '%' || lower(trim(search_text)) || '%'
        or lower(p.display_name) like '%' || lower(trim(search_text)) || '%'
      )
    order by p.display_name
    limit 30;
end;
$;
grant execute on function public.search_members(text) to authenticated;

-- Open an existing one-to-one room or create it for two permanent member accounts.
create or replace function public.open_direct_room(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  current_user_id uuid := (select auth.uid());
  target_is_anonymous boolean;
  target_visibility public.content_visibility;
  room_id uuid;
begin
  if current_user_id is null
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'A permanent member account is required for private messages.';
  end if;
  if other_user_id is null or other_user_id = current_user_id then
    raise exception 'Choose another member.';
  end if;

  select u.is_anonymous, p.visibility
    into target_is_anonymous, target_visibility
  from auth.users u
  join public.profiles p on p.id = u.id
  where u.id = other_user_id;

  if not found or target_is_anonymous or target_visibility not in ('members','public') then
    raise exception 'This member is not available for private messages.';
  end if;

  select r.id into room_id
  from public.chat_rooms r
  where r.room_type = 'direct'
    and exists (select 1 from public.chat_room_members m where m.room_id = r.id and m.user_id = current_user_id)
    and exists (select 1 from public.chat_room_members m where m.room_id = r.id and m.user_id = other_user_id)
    and (select count(*) from public.chat_room_members m where m.room_id = r.id) = 2
  limit 1;

  if room_id is null then
    insert into public.chat_rooms(room_type, title, created_by)
    values ('direct', 'Özel sohbet', current_user_id)
    returning id into room_id;

    insert into public.chat_room_members(room_id, user_id, member_role)
    values
      (room_id, current_user_id, 'owner'),
      (room_id, other_user_id, 'member');
  end if;

  return room_id;
end;
$;
grant execute on function public.open_direct_room(uuid) to authenticated;


-- Public lobby and member-only group/direct rooms.
drop policy if exists "public rooms or room members can read rooms" on public.chat_rooms;
create policy "public rooms or room members can read rooms"
on public.chat_rooms for select to anon, authenticated
using (room_type = 'public' or (select private.is_room_member(id)));
drop policy if exists "members read room membership" on public.chat_room_members;
create policy "members read room membership"
on public.chat_room_members for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_room_member(room_id)));
drop policy if exists "users can join public rooms" on public.chat_room_members;
create policy "users can join public rooms"
on public.chat_room_members for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public')
);
drop policy if exists "users can leave own room membership" on public.chat_room_members;
create policy "users can leave own room membership"
on public.chat_room_members for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "public messages or room members can read messages" on public.chat_messages;
create policy "public messages or room members can read messages"
on public.chat_messages for select to anon, authenticated
using (
  exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public')
  or (select private.is_room_member(room_id))
  or (sender_id = (select auth.uid()))
);
drop policy if exists "users send messages as themselves" on public.chat_messages;
create policy "users send messages as themselves"
on public.chat_messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and char_length(trim(body)) between 1 and 2000
  and (
    exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public')
    or (select private.is_room_member(room_id))
  )
);
drop policy if exists "authors edit own chat messages" on public.chat_messages;
create policy "authors edit own chat messages"
on public.chat_messages for update to authenticated
using (
  sender_id = (select auth.uid())
  and (exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public') or (select private.is_room_member(room_id)))
)
with check (
  sender_id = (select auth.uid())
  and (exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public') or (select private.is_room_member(room_id)))
);
drop policy if exists "authors or moderators delete messages" on public.chat_messages;
create policy "authors or moderators delete messages"
on public.chat_messages for delete to authenticated
using (sender_id = (select auth.uid()) or (select private.can_moderate()));


create or replace function public.guard_chat_message_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sender_id <> old.sender_id or new.room_id <> old.room_id then
    raise exception 'Chat sender and room cannot be changed.';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_zamantarlik_chat_message_update on public.chat_messages;
create trigger guard_zamantarlik_chat_message_update
before update on public.chat_messages
for each row execute procedure public.guard_chat_message_update();

-- Reports can be filed by any temporary or permanent authenticated user; only moderators/admins can review.
drop policy if exists "users submit content reports" on public.content_reports;
create policy "users submit content reports" on public.content_reports for insert to authenticated
with check (reporter_id = (select auth.uid()));
drop policy if exists "moderators review content reports" on public.content_reports;
create policy "moderators review content reports" on public.content_reports for select to authenticated
using (
  (select private.can_moderate())
  or exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = 'moderator'
  )
);
drop policy if exists "moderators update content reports" on public.content_reports;
create policy "moderators update content reports" on public.content_reports for update to authenticated
using (
  (select private.can_moderate())
  or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'moderator')
)
with check (
  (select private.can_moderate())
  or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'moderator')
);

-- Private media bucket. Public media delivery will use short-lived signed URLs after an access check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('zamantarlik-media', 'zamantarlik-media', false, 10485760,
  array['image/jpeg','image/png','image/webp','image/gif','audio/mpeg','audio/mp4','audio/webm','video/mp4','video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "users read own private media" on storage.objects;
create policy "users read own private media"
on storage.objects for select to authenticated
using (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users upload own private media" on storage.objects;
create policy "users upload own private media"
on storage.objects for insert to authenticated
with check (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users update own private media" on storage.objects;
create policy "users update own private media"
on storage.objects for update to authenticated
using (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users delete own private media" on storage.objects;
create policy "users delete own private media"
on storage.objects for delete to authenticated
using (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Explicit Data API grants. RLS remains the authorization boundary.
grant select on public.profiles to anon, authenticated;
grant update on public.profiles to authenticated;
grant select on public.user_roles to authenticated;

grant select on public.memories, public.special_dates, public.dreams to anon, authenticated;
grant insert, update, delete on public.memories, public.special_dates, public.dreams to authenticated;

grant select, insert, update, delete on public.future_letters, public.future_letter_index to authenticated;
grant select, insert, delete on public.content_shares to authenticated;

grant select on public.community_posts to anon, authenticated;
grant insert, update, delete on public.community_posts to authenticated;

grant select on public.chat_rooms to anon, authenticated;
grant select, insert, delete on public.chat_room_members to authenticated;
grant select on public.chat_messages to anon, authenticated;
grant insert, update, delete on public.chat_messages to authenticated;

grant insert, select, update on public.content_reports to authenticated;

-- A public lobby for visitor/guest conversation. Guests authenticate anonymously before posting.
insert into public.chat_rooms (id, room_type, title)
values ('11111111-1111-4111-8111-111111111111', 'public', 'Açık Salon')
on conflict (id) do nothing;

-- Realtime publication: subscribe to message inserts/updates in the public lobby.
do $$ begin
  alter publication supabase_realtime add table public.chat_messages;
  alter publication supabase_realtime add table public.community_posts;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

-- IMPORTANT: After creating your first permanent account, grant the owner role manually:
-- insert into public.user_roles (user_id, role)
-- select id, 'admin'::public.app_role from auth.users where email = 'YOUR_ACCOUNT_EMAIL'
-- on conflict do nothing;
),
  constraint profiles_bio_length check (char_length(bio) <= 280)
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key (user_id, role)
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 12000),
  memory_date date not null default current_date,
  visibility public.content_visibility not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memories_owner_date_idx on public.memories(owner_id, memory_date desc);
create index if not exists memories_visibility_date_idx on public.memories(visibility, memory_date desc);

create table if not exists public.special_dates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  note text not null default '' check (char_length(note) <= 3000),
  event_date date not null,
  visibility public.content_visibility not null default 'private',
  created_at timestamptz not null default now()
);
create index if not exists special_dates_owner_date_idx on public.special_dates(owner_id, event_date);

create table if not exists public.dreams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  note text not null default '' check (char_length(note) <= 5000),
  target_date date,
  completed_at timestamptz,
  visibility public.content_visibility not null default 'private',
  created_at timestamptz not null default now()
);
create index if not exists dreams_owner_idx on public.dreams(owner_id, created_at desc);

-- A future letter is always private; it is not covered by public-content policies.
create table if not exists public.future_letters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 20000),
  open_at timestamptz not null,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  constraint future_letters_open_after_creation check (open_at > created_at)
);
create index if not exists future_letters_owner_open_idx on public.future_letters(owner_id, open_at);

-- Capsule metadata is visible to its owner; letter body remains in future_letters
-- and is not readable until its opening timestamp.
create table if not exists public.future_letter_index (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  open_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint future_letter_index_open_after_creation check (open_at > created_at)
);
create index if not exists future_letter_index_owner_idx on public.future_letter_index(owner_id, open_at);



-- Explicit grants for items shared with selected people.
create table if not exists public.content_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  grantee_id uuid not null references auth.users(id) on delete cascade,
  content_type text not null check (content_type in ('memory','special_date','dream')),
  content_id uuid not null,
  created_at timestamptz not null default now(),
  unique(owner_id, grantee_id, content_type, content_id),
  check (owner_id <> grantee_id)
);
create index if not exists content_shares_grantee_idx on public.content_shares(grantee_id, content_type, content_id);
create index if not exists content_shares_owner_idx on public.content_shares(owner_id);

create or replace function public.validate_content_share_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actual_owner uuid;
begin
  if new.content_type = 'memory' then
    select owner_id into actual_owner from public.memories where id = new.content_id;
  elsif new.content_type = 'special_date' then
    select owner_id into actual_owner from public.special_dates where id = new.content_id;
  elsif new.content_type = 'dream' then
    select owner_id into actual_owner from public.dreams where id = new.content_id;
  end if;
  if actual_owner is null or actual_owner <> new.owner_id then
    raise exception 'Only the content owner can share this item.';
  end if;
  return new;
end;
$$;
drop trigger if exists validate_zamantarlik_content_share_owner on public.content_shares;
create trigger validate_zamantarlik_content_share_owner
before insert or update on public.content_shares
for each row execute procedure public.validate_content_share_owner();


create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  is_hidden boolean not null default false
);
create index if not exists community_posts_created_idx on public.community_posts(created_at desc) where is_hidden = false;

create or replace function public.limit_community_post_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare recent_count integer;
begin
  select count(*) into recent_count
  from public.community_posts p
  where p.author_id = new.author_id
    and p.created_at > now() - interval '1 minute';
  if recent_count >= 2 then
    raise exception 'Biraz beklemeden yeni bir paylaşım yapamazsın.';
  end if;
  return new;
end;
$$;
drop trigger if exists limit_zamantarlik_community_posts on public.community_posts;
create trigger limit_zamantarlik_community_posts
before insert on public.community_posts
for each row execute procedure public.limit_community_post_rate();


create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  room_type text not null check (room_type in ('public','group','direct')),
  title text not null check (char_length(title) between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_room_members (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  member_role text not null default 'member' check (member_role in ('owner','moderator','member')),
  primary key (room_id, user_id)
);
create index if not exists chat_room_members_user_idx on public.chat_room_members(user_id, room_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_display_name text not null default 'Misafir' check (char_length(sender_display_name) between 1 and 60),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
alter table public.chat_messages add column if not exists sender_display_name text not null default 'Misafir';
create index if not exists chat_messages_room_date_idx on public.chat_messages(room_id, created_at desc);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('profile','memory','community_post','chat_message')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz
);
create index if not exists content_reports_status_idx on public.content_reports(status, created_at desc);

-- Helper functions are kept out of the exposed public API schema.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function private.is_room_member(_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.chat_room_members
    where room_id = _room_id and user_id = (select auth.uid())
  );
$$;

grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_room_member(uuid) to anon, authenticated;

-- Automatically create a safe, private profile for every new auth identity.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen_name text;
begin
  chosen_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, 'misafir'), '@', 1), ''),
    'Misafir'
  );

  insert into public.profiles (id, display_name)
  values (new.id, left(chosen_name, 60))
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_zamantarlik on auth.users;
create trigger on_auth_user_created_zamantarlik
  after insert on auth.users
  for each row execute procedure public.handle_new_user();


create or replace function private.can_moderate()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role in ('admin','moderator')
  );
$$;
grant execute on function private.can_moderate() to anon, authenticated;

create or replace function public.prepare_chat_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_count integer;
  profile_name text;
begin
  select p.display_name into profile_name
  from public.profiles p where p.id = new.sender_id;

  new.sender_display_name := left(coalesce(nullif(trim(profile_name), ''), 'Misafir'), 60);

  select count(*) into recent_count
  from public.chat_messages m
  where m.sender_id = new.sender_id
    and m.created_at > now() - interval '10 seconds';

  if recent_count >= 4 then
    raise exception 'Çok hızlı mesaj gönderiyorsun. Biraz bekleyip yeniden dene.';
  end if;

  return new;
end;
$$;

drop trigger if exists prepare_zamantarlik_chat_message on public.chat_messages;
create trigger prepare_zamantarlik_chat_message
before insert on public.chat_messages
for each row execute procedure public.prepare_chat_message();

-- Enable RLS on every user-facing table.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.memories enable row level security;
alter table public.special_dates enable row level security;
alter table public.dreams enable row level security;
alter table public.future_letters enable row level security;
alter table public.future_letter_index enable row level security;
alter table public.content_shares enable row level security;
alter table public.community_posts enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.chat_room_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.content_reports enable row level security;

-- Profile visibility is opt-in. Public fields only; never store email in this table.
drop policy if exists "profiles readable by owner or selected audience" on public.profiles;
create policy "profiles readable by owner or selected audience"
on public.profiles for select to anon, authenticated
using (
  id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
);
drop policy if exists "profile owner updates own profile" on public.profiles;
create policy "profile owner updates own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

drop policy if exists "users can read own role assignments" on public.user_roles;
create policy "users can read own role assignments"
on public.user_roles for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));

-- Memories: owner can do everything; other viewers only see explicitly allowed rows.
drop policy if exists "memories visible by chosen audience" on public.memories;
create policy "memories visible by chosen audience"
on public.memories for select to anon, authenticated
using (
  owner_id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
  or (visibility = 'selected' and exists (
    select 1 from public.content_shares s
    where s.content_type = 'memory' and s.content_id = memories.id and s.owner_id = memories.owner_id and s.grantee_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false'
  ))
);
drop policy if exists "owners create memories" on public.memories;
create policy "owners create memories" on public.memories for insert to authenticated
with check (owner_id = (select auth.uid()));
drop policy if exists "owners update memories" on public.memories;
create policy "owners update memories" on public.memories for update to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists "owners delete memories" on public.memories;
create policy "owners delete memories" on public.memories for delete to authenticated
using (owner_id = (select auth.uid()));

-- Special dates.
drop policy if exists "special dates visible by chosen audience" on public.special_dates;
create policy "special dates visible by chosen audience"
on public.special_dates for select to anon, authenticated
using (
  owner_id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
  or (visibility = 'selected' and exists (
    select 1 from public.content_shares s
    where s.content_type = 'special_date' and s.content_id = special_dates.id and s.owner_id = special_dates.owner_id and s.grantee_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false'
  ))
);
drop policy if exists "owners manage special dates" on public.special_dates;
create policy "owners manage special dates"
on public.special_dates for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

-- Dreams.
drop policy if exists "dreams visible by chosen audience" on public.dreams;
create policy "dreams visible by chosen audience"
on public.dreams for select to anon, authenticated
using (
  owner_id = (select auth.uid())
  or visibility = 'public'
  or (visibility = 'members' and (select auth.uid()) is not null and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false')
  or (visibility = 'selected' and exists (
    select 1 from public.content_shares s
    where s.content_type = 'dream' and s.content_id = dreams.id and s.owner_id = dreams.owner_id and s.grantee_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false'
  ))
);
drop policy if exists "owners manage dreams" on public.dreams;
create policy "owners manage dreams" on public.dreams for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

-- Future letters are strictly private until an explicit future-letter delivery design exists.
drop policy if exists "future letters are private to owner" on public.future_letters;
drop policy if exists "future letter bodies open only after due date" on public.future_letters;
create policy "future letter bodies open only after due date"
on public.future_letters for select to authenticated
using (owner_id = (select auth.uid()) and open_at <= now());
drop policy if exists "owners create future letter bodies" on public.future_letters;
create policy "owners create future letter bodies" on public.future_letters for insert to authenticated
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners edit unopened future letter bodies" on public.future_letters;
create policy "owners edit unopened future letter bodies" on public.future_letters for update to authenticated
using (owner_id = (select auth.uid()) and open_at > now())
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners delete future letter bodies" on public.future_letters;
create policy "owners delete future letter bodies" on public.future_letters for delete to authenticated
using (owner_id = (select auth.uid()));

drop policy if exists "owners read future letter index" on public.future_letter_index;
create policy "owners read future letter index" on public.future_letter_index for select to authenticated
using (owner_id = (select auth.uid()));
drop policy if exists "owners create future letter index" on public.future_letter_index;
create policy "owners create future letter index" on public.future_letter_index for insert to authenticated
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners update future letter index" on public.future_letter_index;
create policy "owners update future letter index" on public.future_letter_index for update to authenticated
using (owner_id = (select auth.uid()) and open_at > now())
with check (owner_id = (select auth.uid()) and open_at > now());
drop policy if exists "owners delete future letter index" on public.future_letter_index;
create policy "owners delete future letter index" on public.future_letter_index for delete to authenticated
using (owner_id = (select auth.uid()));

-- Explicit sharing grants.
drop policy if exists "share grants visible to owner or recipient" on public.content_shares;
create policy "share grants visible to owner or recipient"
on public.content_shares for select to authenticated
using (owner_id = (select auth.uid()) or grantee_id = (select auth.uid()));
drop policy if exists "owners create share grants" on public.content_shares;
create policy "owners create share grants" on public.content_shares for insert to authenticated
with check (owner_id = (select auth.uid()));
drop policy if exists "owners revoke share grants" on public.content_shares;
create policy "owners revoke share grants" on public.content_shares for delete to authenticated
using (owner_id = (select auth.uid()));

-- Public community posts are visible to all visitors. Publishing still requires a temporary or permanent identity.
drop policy if exists "visible community posts are public" on public.community_posts;
create policy "visible community posts are public"
on public.community_posts for select to anon, authenticated
using (is_hidden = false or author_id = (select auth.uid()) or (select private.can_moderate()));
drop policy if exists "identified users publish community posts" on public.community_posts;
create policy "identified users publish community posts" on public.community_posts for insert to authenticated
with check (author_id = (select auth.uid()));

drop policy if exists "moderators update community posts" on public.community_posts;
create policy "moderators update community posts"
on public.community_posts for update to authenticated
using ((select private.can_moderate()))
with check ((select private.can_moderate()));
drop policy if exists "authors update their own posts" on public.community_posts;
create policy "authors update their own posts" on public.community_posts for update to authenticated
using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists "authors or moderators remove posts" on public.community_posts;
create policy "authors or moderators remove posts" on public.community_posts for delete to authenticated
using (author_id = (select auth.uid()) or (select private.can_moderate()));


-- Admin-only directory function. It exposes only account-management fields and never content.
create or replace function public.admin_user_directory(search_text text default null)
returns table (
  user_id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  assigned_role text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Admin role required.';
  end if;
  return query
    select u.id,
           u.email::text,
           coalesce(p.display_name, 'Misafir')::text,
           u.created_at,
           coalesce((
             select ur.role::text from public.user_roles ur
             where ur.user_id = u.id
             order by case ur.role when 'admin' then 1 when 'moderator' then 2 else 3 end
             limit 1
           ), 'member')::text
    from auth.users u
    left join public.profiles p on p.id = u.id
    where search_text is null
       or trim(search_text) = ''
       or lower(coalesce(u.email, '')) like '%' || lower(trim(search_text)) || '%'
       or lower(coalesce(p.display_name, '')) like '%' || lower(trim(search_text)) || '%'
       or u.id::text = trim(search_text)
    order by u.created_at desc
    limit 100;
end;
$$;
grant execute on function public.admin_user_directory(text) to authenticated;

create or replace function public.admin_set_user_role(target_user_id uuid, new_role public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_count integer;
begin
  if not private.is_admin() then
    raise exception 'Admin role required.';
  end if;
  if target_user_id is null then
    raise exception 'User ID is required.';
  end if;
  if target_user_id = (select auth.uid()) and new_role <> 'admin' then
    raise exception 'You cannot remove your own last admin access here.';
  end if;
  if new_role <> 'admin' then
    select count(*) into admin_count from public.user_roles where role = 'admin';
    if exists (select 1 from public.user_roles where user_id = target_user_id and role = 'admin')
       and admin_count <= 1 then
      raise exception 'The last administrator cannot be demoted.';
    end if;
  end if;
  delete from public.user_roles where user_id = target_user_id;
  insert into public.user_roles(user_id, role, granted_by)
  values (target_user_id, new_role, (select auth.uid()));
end;
$$;
grant execute on function public.admin_set_user_role(uuid, public.app_role) to authenticated;

-- Member search returns only members who allow member-level profile discovery.
create or replace function public.search_members(search_text text default null)
returns table (
  user_id uuid,
  username text,
  display_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $
begin
  if (select auth.uid()) is null
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'A permanent member account is required.';
  end if;

  return query
    select p.id, p.username, p.display_name
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.is_anonymous = false
      and p.id <> (select auth.uid())
      and p.visibility in ('members','public')
      and (
        search_text is null or trim(search_text) = ''
        or lower(coalesce(p.username,'')) like '%' || lower(trim(search_text)) || '%'
        or lower(p.display_name) like '%' || lower(trim(search_text)) || '%'
      )
    order by p.display_name
    limit 30;
end;
$;
grant execute on function public.search_members(text) to authenticated;

-- Open an existing one-to-one room or create it for two permanent member accounts.
create or replace function public.open_direct_room(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  current_user_id uuid := (select auth.uid());
  target_is_anonymous boolean;
  target_visibility public.content_visibility;
  room_id uuid;
begin
  if current_user_id is null
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'A permanent member account is required for private messages.';
  end if;
  if other_user_id is null or other_user_id = current_user_id then
    raise exception 'Choose another member.';
  end if;

  select u.is_anonymous, p.visibility
    into target_is_anonymous, target_visibility
  from auth.users u
  join public.profiles p on p.id = u.id
  where u.id = other_user_id;

  if not found or target_is_anonymous or target_visibility not in ('members','public') then
    raise exception 'This member is not available for private messages.';
  end if;

  select r.id into room_id
  from public.chat_rooms r
  where r.room_type = 'direct'
    and exists (select 1 from public.chat_room_members m where m.room_id = r.id and m.user_id = current_user_id)
    and exists (select 1 from public.chat_room_members m where m.room_id = r.id and m.user_id = other_user_id)
    and (select count(*) from public.chat_room_members m where m.room_id = r.id) = 2
  limit 1;

  if room_id is null then
    insert into public.chat_rooms(room_type, title, created_by)
    values ('direct', 'Özel sohbet', current_user_id)
    returning id into room_id;

    insert into public.chat_room_members(room_id, user_id, member_role)
    values
      (room_id, current_user_id, 'owner'),
      (room_id, other_user_id, 'member');
  end if;

  return room_id;
end;
$;
grant execute on function public.open_direct_room(uuid) to authenticated;


-- Public lobby and member-only group/direct rooms.
drop policy if exists "public rooms or room members can read rooms" on public.chat_rooms;
create policy "public rooms or room members can read rooms"
on public.chat_rooms for select to anon, authenticated
using (room_type = 'public' or (select private.is_room_member(id)));
drop policy if exists "members read room membership" on public.chat_room_members;
create policy "members read room membership"
on public.chat_room_members for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_room_member(room_id)));
drop policy if exists "users can join public rooms" on public.chat_room_members;
create policy "users can join public rooms"
on public.chat_room_members for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public')
);
drop policy if exists "users can leave own room membership" on public.chat_room_members;
create policy "users can leave own room membership"
on public.chat_room_members for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "public messages or room members can read messages" on public.chat_messages;
create policy "public messages or room members can read messages"
on public.chat_messages for select to anon, authenticated
using (
  exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public')
  or (select private.is_room_member(room_id))
  or (sender_id = (select auth.uid()))
);
drop policy if exists "users send messages as themselves" on public.chat_messages;
create policy "users send messages as themselves"
on public.chat_messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and char_length(trim(body)) between 1 and 2000
  and (
    exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public')
    or (select private.is_room_member(room_id))
  )
);
drop policy if exists "authors edit own chat messages" on public.chat_messages;
create policy "authors edit own chat messages"
on public.chat_messages for update to authenticated
using (
  sender_id = (select auth.uid())
  and (exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public') or (select private.is_room_member(room_id)))
)
with check (
  sender_id = (select auth.uid())
  and (exists (select 1 from public.chat_rooms r where r.id = room_id and r.room_type = 'public') or (select private.is_room_member(room_id)))
);
drop policy if exists "authors or moderators delete messages" on public.chat_messages;
create policy "authors or moderators delete messages"
on public.chat_messages for delete to authenticated
using (sender_id = (select auth.uid()) or (select private.can_moderate()));


create or replace function public.guard_chat_message_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sender_id <> old.sender_id or new.room_id <> old.room_id then
    raise exception 'Chat sender and room cannot be changed.';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_zamantarlik_chat_message_update on public.chat_messages;
create trigger guard_zamantarlik_chat_message_update
before update on public.chat_messages
for each row execute procedure public.guard_chat_message_update();

-- Reports can be filed by any temporary or permanent authenticated user; only moderators/admins can review.
drop policy if exists "users submit content reports" on public.content_reports;
create policy "users submit content reports" on public.content_reports for insert to authenticated
with check (reporter_id = (select auth.uid()));
drop policy if exists "moderators review content reports" on public.content_reports;
create policy "moderators review content reports" on public.content_reports for select to authenticated
using (
  (select private.can_moderate())
  or exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = 'moderator'
  )
);
drop policy if exists "moderators update content reports" on public.content_reports;
create policy "moderators update content reports" on public.content_reports for update to authenticated
using (
  (select private.can_moderate())
  or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'moderator')
)
with check (
  (select private.can_moderate())
  or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'moderator')
);

-- Private media bucket. Public media delivery will use short-lived signed URLs after an access check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('zamantarlik-media', 'zamantarlik-media', false, 10485760,
  array['image/jpeg','image/png','image/webp','image/gif','audio/mpeg','audio/mp4','audio/webm','video/mp4','video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "users read own private media" on storage.objects;
create policy "users read own private media"
on storage.objects for select to authenticated
using (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users upload own private media" on storage.objects;
create policy "users upload own private media"
on storage.objects for insert to authenticated
with check (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users update own private media" on storage.objects;
create policy "users update own private media"
on storage.objects for update to authenticated
using (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users delete own private media" on storage.objects;
create policy "users delete own private media"
on storage.objects for delete to authenticated
using (bucket_id = 'zamantarlik-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Explicit Data API grants. RLS remains the authorization boundary.
grant select on public.profiles to anon, authenticated;
grant update on public.profiles to authenticated;
grant select on public.user_roles to authenticated;

grant select on public.memories, public.special_dates, public.dreams to anon, authenticated;
grant insert, update, delete on public.memories, public.special_dates, public.dreams to authenticated;

grant select, insert, update, delete on public.future_letters, public.future_letter_index to authenticated;
grant select, insert, delete on public.content_shares to authenticated;

grant select on public.community_posts to anon, authenticated;
grant insert, update, delete on public.community_posts to authenticated;

grant select on public.chat_rooms to anon, authenticated;
grant select, insert, delete on public.chat_room_members to authenticated;
grant select on public.chat_messages to anon, authenticated;
grant insert, update, delete on public.chat_messages to authenticated;

grant insert, select, update on public.content_reports to authenticated;

-- A public lobby for visitor/guest conversation. Guests authenticate anonymously before posting.
insert into public.chat_rooms (id, room_type, title)
values ('11111111-1111-4111-8111-111111111111', 'public', 'Açık Salon')
on conflict (id) do nothing;

-- Realtime publication: subscribe to message inserts/updates in the public lobby.
do $$ begin
  alter publication supabase_realtime add table public.chat_messages;
  alter publication supabase_realtime add table public.community_posts;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

-- IMPORTANT: After creating your first permanent account, grant the owner role manually:
-- insert into public.user_roles (user_id, role)
-- select id, 'admin'::public.app_role from auth.users where email = 'YOUR_ACCOUNT_EMAIL'
-- on conflict do nothing;
