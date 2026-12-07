-- First-stage account system: invitation-only signup and a protected profile table.
-- Run this migration in the Supabase SQL Editor or through Supabase CLI migrations.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.invitation_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  max_uses integer not null default 1 check (max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint invitation_code_use_limit check (used_count <= max_uses)
);

alter table public.invitation_codes enable row level security;
revoke all on table public.invitation_codes from anon, authenticated;
grant all on table public.invitation_codes to service_role;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon;
grant select on table public.profiles to authenticated;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

create or replace function public.enforce_signup_invitation_code()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  submitted_code text;
  submitted_hash text;
  consumed_invitation_id uuid;
begin
  submitted_code := nullif(btrim(new.raw_user_meta_data ->> 'invite_code'), '');

  if submitted_code is null then
    raise exception 'INVITE_CODE_REQUIRED';
  end if;

  submitted_hash := encode(digest(upper(submitted_code), 'sha256'), 'hex');

  -- A conditional UPDATE is atomic. Concurrent registrations cannot exceed max_uses.
  update public.invitation_codes
     set used_count = used_count + 1
   where code_hash = submitted_hash
     and is_active = true
     and used_count < max_uses
     and (expires_at is null or expires_at > now())
  returning id into consumed_invitation_id;

  if consumed_invitation_id is null then
    raise exception 'INVITE_CODE_INVALID_OR_EXPIRED';
  end if;

  -- Do not retain the submitted invitation code in auth user metadata.
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'invite_code';
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'user');
  return new;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update
    set email = excluded.email,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists before_auth_user_created_require_invite on auth.users;
create trigger before_auth_user_created_require_invite
  before insert on auth.users
  for each row execute procedure public.enforce_signup_invitation_code();

drop trigger if exists on_auth_user_created_create_profile on auth.users;
create trigger on_auth_user_created_create_profile
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

-- Example: create an invite code without storing its plaintext value in the database.
-- Replace the placeholder in the SQL Editor with a strong, randomly generated code.
-- insert into public.invitation_codes (code_hash, max_uses, expires_at)
-- values (
--   encode(digest(upper('REPLACE-WITH-RANDOM-INVITE-CODE'), 'sha256'), 'hex'),
--   1,
--   now() + interval '14 days'
-- );
