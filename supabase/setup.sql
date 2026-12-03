-- Brainfoam database setup
-- Paste ALL of this into Supabase -> SQL Editor -> New query, then press Run.
-- It is safe to run again later (it only adds what is missing).

-- ---------- tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.foams (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  name text not null check (char_length(name) between 1 and 60),
  code text unique not null,
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.foam_members (
  foam_id text not null references public.foams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (foam_id, user_id)
);

-- one row per idea; foam_id empty = your private foam
create table if not exists public.ideas (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,60}$'),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  foam_id text references public.foams(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists ideas_owner_idx on public.ideas(owner) where foam_id is null;
create index if not exists ideas_foam_idx on public.ideas(foam_id);

alter table public.ideas replica identity full;
alter table public.user_settings replica identity full;
alter table public.foam_members replica identity full;

-- ---------- helpers ----------
create or replace function public.is_foam_member(f text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.foam_members where foam_id = f and user_id = auth.uid());
$$;

-- every new account gets a profile with its username
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, username)
  values (new.id, coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- make a shared foam (you become its owner and first member); returns its 6-letter join code
create or replace function public.create_foam(p_id text, p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare c text; tries int := 0;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into c from generate_series(1, 6);
    exit when not exists (select 1 from public.foams where code = c);
    tries := tries + 1;
    if tries > 20 then raise exception 'Could not make a code'; end if;
  end loop;
  insert into public.foams(id, name, code, owner) values (p_id, left(trim(p_name), 60), c, auth.uid());
  insert into public.foam_members(foam_id, user_id) values (p_id, auth.uid());
  return c;
end $$;

-- join a shared foam with its code; returns the foam id, or null if no foam has that code
create or replace function public.join_foam(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare f text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into f from public.foams where code = upper(trim(p_code));
  if f is null then return null; end if;
  insert into public.foam_members(foam_id, user_id) values (f, auth.uid()) on conflict do nothing;
  return f;
end $$;

revoke all on function public.create_foam(text, text) from public, anon;
revoke all on function public.join_foam(text) from public, anon;
grant execute on function public.create_foam(text, text) to authenticated;
grant execute on function public.join_foam(text) to authenticated;
grant execute on function public.is_foam_member(text) to authenticated;

-- ---------- who can see and change what ----------
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.foams enable row level security;
alter table public.foam_members enable row level security;
alter table public.ideas enable row level security;

drop policy if exists "signed-in people can see usernames" on public.profiles;
create policy "signed-in people can see usernames" on public.profiles
  for select to authenticated using (true);

drop policy if exists "only you see your settings" on public.user_settings;
create policy "only you see your settings" on public.user_settings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "members see their foams" on public.foams;
create policy "members see their foams" on public.foams
  for select to authenticated using (public.is_foam_member(id));
drop policy if exists "owner renames foam" on public.foams;
create policy "owner renames foam" on public.foams
  for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "owner deletes foam" on public.foams;
create policy "owner deletes foam" on public.foams
  for delete to authenticated using (owner = auth.uid());

drop policy if exists "members see members" on public.foam_members;
create policy "members see members" on public.foam_members
  for select to authenticated using (public.is_foam_member(foam_id));
drop policy if exists "leave a foam" on public.foam_members;
create policy "leave a foam" on public.foam_members
  for delete to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.foams f where f.id = foam_id and f.owner = auth.uid()));

drop policy if exists "see ideas" on public.ideas;
create policy "see ideas" on public.ideas for select to authenticated using (
  (foam_id is null and owner = auth.uid()) or (foam_id is not null and public.is_foam_member(foam_id)));
drop policy if exists "add ideas" on public.ideas;
create policy "add ideas" on public.ideas for insert to authenticated with check (
  owner = auth.uid() and (foam_id is null or public.is_foam_member(foam_id)));
drop policy if exists "edit ideas" on public.ideas;
create policy "edit ideas" on public.ideas for update to authenticated using (
  (foam_id is null and owner = auth.uid()) or (foam_id is not null and public.is_foam_member(foam_id)))
  with check ((foam_id is null and owner = auth.uid()) or (foam_id is not null and public.is_foam_member(foam_id)));
drop policy if exists "delete ideas" on public.ideas;
create policy "delete ideas" on public.ideas for delete to authenticated using (
  (foam_id is null and owner = auth.uid()) or (foam_id is not null and public.is_foam_member(foam_id)));

-- ---------- live updates between devices ----------
do $$
declare t text;
begin
  foreach t in array array['ideas', 'user_settings', 'foams', 'foam_members'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then null;
    end;
  end loop;
end $$;

-- ---------- file uploads (PDFs, pictures, documents) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('files', 'files', true, 20971520)
on conflict (id) do update set public = true, file_size_limit = 20971520;

drop policy if exists "upload into your own folder" on storage.objects;
create policy "upload into your own folder" on storage.objects
  for insert to authenticated with check (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete your own files" on storage.objects;
create policy "delete your own files" on storage.objects
  for delete to authenticated using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
