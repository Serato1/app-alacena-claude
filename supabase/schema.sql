-- =====================================================================
-- Alacena — esquema de base de datos para Supabase
-- Ejecuta este archivo completo en Supabase → SQL Editor.
-- Es idempotente: puedes volver a ejecutarlo sin perder datos.
--
-- Modelo:
--   * Cada usuario tiene su propio hogar privado (se crea solo al registrarse).
--   * Un hogar puede compartirse invitando a otras personas por correo.
--   * Row Level Security: nadie puede leer ni modificar datos de un hogar
--     al que no pertenece.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Mi hogar' check (char_length(name) between 1 and 80),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  email        text,
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on public.household_members (user_id);

create table if not exists public.household_invites (
  household_id uuid not null references public.households (id) on delete cascade,
  email        text not null,
  invited_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  primary key (household_id, email)
);
create index if not exists household_invites_email_idx on public.household_invites (email);

create table if not exists public.items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  list         text not null check (list in ('pantry', 'shopping', 'butcher', 'pets', 'wishes')),
  data         jsonb not null default '{}'::jsonb,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists items_household_idx on public.items (household_id, list);

create table if not exists public.activity (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid default auth.uid() references auth.users (id) on delete set null,
  user_email   text,
  message      text not null check (char_length(message) <= 300),
  created_at   timestamptz not null default now()
);
create index if not exists activity_household_idx on public.activity (household_id, created_at desc);

-- ---------------------------------------------------------------------
-- Funciones auxiliares
-- ---------------------------------------------------------------------

-- ¿El usuario actual pertenece al hogar? (security definer evita recursión en RLS)
create or replace function public.is_member(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
  );
$$;

create or replace function public.is_owner(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid() and role = 'owner'
  );
$$;

-- Mantiene updated_at y evita que se mueva un ítem a otro hogar.
create or replace function public.items_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.household_id := old.household_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
  for each row execute function public.items_touch();

-- Crea un hogar privado para el usuario y lo une a las invitaciones pendientes.
create or replace function public.setup_user(uid uuid, uemail text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
begin
  if not exists (select 1 from public.household_members where user_id = uid and role = 'owner') then
    insert into public.households (name, created_by) values ('Mi hogar', uid) returning id into hid;
    insert into public.household_members (household_id, user_id, role, email)
      values (hid, uid, 'owner', lower(uemail));
  end if;

  insert into public.household_members (household_id, user_id, role, email)
    select i.household_id, uid, 'member', lower(uemail)
    from public.household_invites i
    where i.email = lower(uemail)
  on conflict do nothing;

  delete from public.household_invites where email = lower(uemail);
end;
$$;
revoke all on function public.setup_user(uuid, text) from public, anon, authenticated;

-- Trigger: al registrarse un usuario nuevo.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform public.setup_user(new.id, coalesce(new.email, ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- RPC (llamadas desde la app)
-- ---------------------------------------------------------------------

-- Garantiza que el usuario actual tenga su hogar (útil para cuentas creadas
-- antes de instalar este esquema) y acepta invitaciones pendientes.
create or replace function public.ensure_household()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  uemail text;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  select email into uemail from auth.users where id = auth.uid();
  perform public.setup_user(auth.uid(), coalesce(uemail, ''));
end;
$$;
grant execute on function public.ensure_household() to authenticated;

-- Invita a alguien por correo. Si ya tiene cuenta queda agregado al instante;
-- si no, quedará agregado cuando se registre con ese correo.
create or replace function public.invite_member(hid uuid, member_email text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  target uuid;
  clean_email text := lower(trim(member_email));
begin
  if not public.is_member(hid) then
    raise exception 'No perteneces a este hogar';
  end if;
  if clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Correo inválido';
  end if;

  select id into target from auth.users where lower(email) = clean_email limit 1;

  if target is not null then
    insert into public.household_members (household_id, user_id, role, email)
      values (hid, target, 'member', clean_email)
    on conflict do nothing;
    return 'added';
  end if;

  insert into public.household_invites (household_id, email, invited_by)
    values (hid, clean_email, auth.uid())
  on conflict do nothing;
  return 'invited';
end;
$$;
grant execute on function public.invite_member(uuid, text) to authenticated;

-- Crea un hogar adicional (por ejemplo, la casa de la playa).
create or replace function public.create_household(household_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
  uemail text;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  select email into uemail from auth.users where id = auth.uid();
  insert into public.households (name, created_by)
    values (coalesce(nullif(trim(household_name), ''), 'Mi hogar'), auth.uid())
    returning id into hid;
  insert into public.household_members (household_id, user_id, role, email)
    values (hid, auth.uid(), 'owner', lower(uemail));
  return hid;
end;
$$;
grant execute on function public.create_household(text) to authenticated;

-- Suma/resta de forma atómica a un campo numérico de un ítem (sin pisar
-- cambios hechos desde otro dispositivo). Respeta RLS (security invoker).
create or replace function public.adjust_number(item_id uuid, field text, delta numeric, min_value numeric default 0)
returns jsonb
language sql security invoker set search_path = public
as $$
  update public.items
     set data = jsonb_set(
           data, array[field],
           to_jsonb(greatest(min_value, coalesce((data ->> field)::numeric, 0) + delta))
         )
   where id = item_id
  returning data;
$$;
grant execute on function public.adjust_number(uuid, text, numeric, numeric) to authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.items             enable row level security;
alter table public.activity          enable row level security;

drop policy if exists "households_select" on public.households;
create policy "households_select" on public.households
  for select to authenticated using (public.is_member(id));

drop policy if exists "households_update" on public.households;
create policy "households_update" on public.households
  for update to authenticated using (public.is_member(id)) with check (public.is_member(id));

drop policy if exists "households_delete" on public.households;
create policy "households_delete" on public.households
  for delete to authenticated using (public.is_owner(id));

drop policy if exists "members_select" on public.household_members;
create policy "members_select" on public.household_members
  for select to authenticated using (public.is_member(household_id));

-- Puedes salir de un hogar (excepto del tuyo propio) o, si eres dueño, quitar a otros.
drop policy if exists "members_delete" on public.household_members;
create policy "members_delete" on public.household_members
  for delete to authenticated using (
    (user_id = auth.uid() and role <> 'owner')
    or (public.is_owner(household_id) and user_id <> auth.uid())
  );

drop policy if exists "invites_select" on public.household_invites;
create policy "invites_select" on public.household_invites
  for select to authenticated using (public.is_member(household_id));

drop policy if exists "invites_delete" on public.household_invites;
create policy "invites_delete" on public.household_invites
  for delete to authenticated using (public.is_member(household_id));

drop policy if exists "items_all" on public.items;
create policy "items_all" on public.items
  for all to authenticated
  using (public.is_member(household_id))
  with check (public.is_member(household_id));

drop policy if exists "activity_select" on public.activity;
create policy "activity_select" on public.activity
  for select to authenticated using (public.is_member(household_id));

drop policy if exists "activity_insert" on public.activity;
create policy "activity_insert" on public.activity
  for insert to authenticated with check (public.is_member(household_id) and user_id = auth.uid());

-- Permisos de tabla (RLS decide qué filas).
grant select, update, delete on public.households to authenticated;
grant select, delete on public.household_members to authenticated;
grant select, delete on public.household_invites to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant select, insert on public.activity to authenticated;
revoke all on public.households, public.household_members, public.household_invites,
              public.items, public.activity from anon;

-- ---------------------------------------------------------------------
-- Realtime (sincronización en vivo entre dispositivos)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.items;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.activity;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.household_members;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;

-- Crea hogares para usuarios que ya existían antes de instalar el esquema.
do $$
declare
  u record;
begin
  for u in select id, email from auth.users loop
    perform public.setup_user(u.id, coalesce(u.email, ''));
  end loop;
end;
$$;
