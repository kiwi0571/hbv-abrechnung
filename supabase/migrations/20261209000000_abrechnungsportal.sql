-- HBV-Abrechnungsportal: Tabellen, Zugriffsregeln und Belegspeicher
-- Erster Teil. Danach folgt 20261209000100_hilfsfunktionen_privat.sql (Hilfsfunktionen im nicht öffentlichen Schema).
-- Im Projekt „HBV Abrechnung“ (qnuqtvbztdkhjxqonhcn) bereits eingespielt.

-- ---------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  role        text not null default 'user' check (role in ('user', 'admin')),
  blocked     boolean not null default false,
  std_konto   text not null default '',
  data        jsonb not null default '{}'::jsonb,   -- Name, Adresse, Bankverbindung, Funktionen, Lizenzen
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.app_config (
  key         text primary key,                      -- rates, accounts, specials, settings
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

create table if not exists public.claim_counter (
  year  int primary key,
  last  int not null default 0
);

create table if not exists public.claims (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  nr            text unique,                         -- z. B. 2026-0001, vergibt die Datenbank beim Einreichen
  status        text not null default 'entwurf' check (status in ('entwurf', 'versendet', 'ausgezahlt')),
  data          jsonb not null default '{}'::jsonb,  -- Kopfdaten, Positionen, Belege, Stammdaten-Kopie, Protokoll
  total         numeric(12, 2),
  sent_at       timestamptz,
  mail_sent_at  timestamptz,
  mail_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists claims_user_idx on public.claims (user_id);
create index if not exists claims_status_idx on public.claims (status);

-- ---------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and not blocked)
$$;

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and not blocked)
$$;

create or replace function public.is_service() returns boolean
language sql stable as $$
  select coalesce(auth.role(), '') = 'service_role'
$$;

-- Neues Konto -> Profil anlegen
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Rolle, Sperre und Standardkonto darf nur die Geschäftsstelle ändern
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_service() or public.is_admin()) then
    new.id := old.id; new.email := old.email; new.role := old.role;
    new.blocked := old.blocked; new.std_konto := old.std_konto; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles
  for each row execute function public.protect_profile();

-- Abrechnungsnummer vergeben und geschützte Felder sichern
create or replace function public.claims_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int; n int;
begin
  if tg_op = 'UPDATE' then
    if not (public.is_service() or public.is_admin()) then
      new.id := old.id; new.user_id := old.user_id; new.nr := old.nr;
      new.mail_sent_at := old.mail_sent_at; new.mail_error := old.mail_error; new.created_at := old.created_at;
    end if;
    if new.nr is null then new.nr := old.nr; end if;
  else
    if not (public.is_service() or public.is_admin()) then
      new.user_id := auth.uid(); new.nr := null; new.mail_sent_at := null; new.mail_error := null;
    end if;
    -- Bei upsert läuft dieser Zweig auch für bestehende Zeilen: dann keine neue Nummer ziehen
    if exists (select 1 from public.claims where id = new.id) then
      new.updated_at := now();
      return new;
    end if;
  end if;
  if new.status <> 'entwurf' and new.nr is null then
    y := extract(year from now())::int;
    insert into public.claim_counter (year, last) values (y, 1)
      on conflict (year) do update set last = public.claim_counter.last + 1
      returning last into n;
    new.nr := y || '-' || lpad(n::text, 4, '0');
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists claims_guard on public.claims;
create trigger claims_guard before insert or update on public.claims
  for each row execute function public.claims_guard();

-- ---------------------------------------------------------------
-- Zugriffsregeln (Row Level Security)
-- ---------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.app_config    enable row level security;
alter table public.claim_counter enable row level security;
alter table public.claims        enable row level security;

drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

drop policy if exists "config_select" on public.app_config;
create policy "config_select" on public.app_config for select to authenticated using (true);
drop policy if exists "config_write" on public.app_config;
create policy "config_write" on public.app_config for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Eigene Abrechnungen sehen; ändern nur als Entwurf; einreichen = Entwurf -> versendet
drop policy if exists "claims_select" on public.claims;
create policy "claims_select" on public.claims for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "claims_insert" on public.claims;
create policy "claims_insert" on public.claims for insert to authenticated
  with check ((user_id = auth.uid() and status = 'entwurf' and public.is_active()) or public.is_admin());
drop policy if exists "claims_update" on public.claims;
create policy "claims_update" on public.claims for update to authenticated
  using ((user_id = auth.uid() and status = 'entwurf' and public.is_active()) or public.is_admin())
  with check ((user_id = auth.uid() and status in ('entwurf', 'versendet')) or public.is_admin());
drop policy if exists "claims_delete" on public.claims;
create policy "claims_delete" on public.claims for delete to authenticated
  using ((user_id = auth.uid() and status = 'entwurf') or public.is_admin());

-- ---------------------------------------------------------------
-- Belegspeicher: privat, je Person ein Ordner (erste Pfadebene = Konto-ID)
-- ---------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('belege', 'belege', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "belege_select" on storage.objects;
create policy "belege_select" on storage.objects for select to authenticated
  using (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "belege_insert" on storage.objects;
create policy "belege_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "belege_update" on storage.objects;
create policy "belege_update" on storage.objects for update to authenticated
  using (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()))
  with check (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "belege_delete" on storage.objects;
create policy "belege_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------------------------------------------------------------
-- Nach der Registrierung der Geschäftsstelle einmal ausführen (E-Mail anpassen):
-- update public.profiles set role = 'admin' where email = 'geschaeftsstelle@hbv-basketball.de';
-- ---------------------------------------------------------------
