-- Zweiter Teil: Hilfsfunktionen in ein nicht öffentliches Schema verschieben (nicht über die API aufrufbar)
-- und Schutzregeln nur für Zugriffe über die Webseite anwenden (SQL-Editor und Mailfunktion bleiben frei).
-- Im Projekt „HBV Abrechnung“ (qnuqtvbztdkhjxqonhcn) bereits eingespielt.

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and not blocked)
$$;
create or replace function private.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and not blocked)
$$;
create or replace function private.is_api_user() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.role(), '') in ('authenticated', 'anon')
$$;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if private.is_api_user() and not private.is_admin() then
    new.id := old.id; new.email := old.email; new.role := old.role;
    new.blocked := old.blocked; new.std_konto := old.std_konto; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.claims_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int; n int; guarded boolean := private.is_api_user() and not private.is_admin();
begin
  if tg_op = 'UPDATE' then
    if guarded then
      new.id := old.id; new.user_id := old.user_id; new.nr := old.nr;
      new.mail_sent_at := old.mail_sent_at; new.mail_error := old.mail_error; new.created_at := old.created_at;
    end if;
    if new.nr is null then new.nr := old.nr; end if;
  else
    if guarded then
      new.user_id := auth.uid(); new.nr := null; new.mail_sent_at := null; new.mail_error := null;
    end if;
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
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_profile() from public, anon, authenticated;
revoke execute on function public.claims_guard() from public, anon, authenticated;

drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid() or private.is_admin());
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (id = auth.uid() or private.is_admin())
  with check (id = auth.uid() or private.is_admin());
drop policy if exists "config_write" on public.app_config;
create policy "config_write" on public.app_config for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
drop policy if exists "claims_select" on public.claims;
create policy "claims_select" on public.claims for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
drop policy if exists "claims_insert" on public.claims;
create policy "claims_insert" on public.claims for insert to authenticated
  with check ((user_id = auth.uid() and status = 'entwurf' and private.is_active()) or private.is_admin());
drop policy if exists "claims_update" on public.claims;
create policy "claims_update" on public.claims for update to authenticated
  using ((user_id = auth.uid() and status = 'entwurf' and private.is_active()) or private.is_admin())
  with check ((user_id = auth.uid() and status in ('entwurf', 'versendet')) or private.is_admin());
drop policy if exists "claims_delete" on public.claims;
create policy "claims_delete" on public.claims for delete to authenticated
  using ((user_id = auth.uid() and status = 'entwurf') or private.is_admin());
drop policy if exists "belege_select" on storage.objects;
create policy "belege_select" on storage.objects for select to authenticated
  using (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin()));
drop policy if exists "belege_insert" on storage.objects;
create policy "belege_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin()));
drop policy if exists "belege_update" on storage.objects;
create policy "belege_update" on storage.objects for update to authenticated
  using (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin()))
  with check (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin()));
drop policy if exists "belege_delete" on storage.objects;
create policy "belege_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin()));

drop function if exists public.is_admin();
drop function if exists public.is_active();
drop function if exists public.is_service();
