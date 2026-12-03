-- =====================================================================
-- Mi Alacena — esquema de base de datos (Supabase / Postgres)
--
-- Refleja las tablas, columnas y funciones que usa la app. Tu proyecto de
-- Supabase actual YA tiene este esquema: este archivo sirve para crear un
-- proyecto nuevo desde cero (SQL Editor → pegar → Run) o como referencia.
-- Es idempotente: se puede ejecutar más de una vez.
--
-- Modelo de privacidad:
--   * Cada persona inicia sesión con su propia cuenta.
--   * Cada hogar tiene su propia despensa; solo sus integrantes la ven.
--   * Se entra a un hogar ajeno únicamente con una invitación (código de un
--     solo uso, ligado a un correo, que vence en 7 días).
--   * Row Level Security en todas las tablas.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- Hogares
create table if not exists public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(trim(name)) between 1 and 80),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null default 'Integrante',
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on public.household_members (user_id);

create table if not exists public.household_invitations (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email        text not null,
  token        uuid not null unique default gen_random_uuid(),
  invited_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  used_at      timestamptz,
  used_by      uuid references auth.users (id) on delete set null
);
create index if not exists household_invitations_household_idx on public.household_invitations (household_id);

-- ---------------------------------------------------------------- Datos del hogar
create table if not exists public.pantry (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) <= 120),
  qty          numeric not null default 0 check (qty >= 0),
  unit         text not null default 'unid',
  cat          text not null default 'Otros',
  added_by     text,
  created_at   timestamptz not null default now()
);

create table if not exists public.shopping (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) <= 120),
  qty          numeric not null default 1 check (qty >= 0),
  unit         text not null default 'unid',
  price        numeric not null default 0 check (price >= 0),
  unit_price   numeric not null default 0 check (unit_price >= 0),
  cat          text not null default 'Otros',
  added_by     text,
  created_at   timestamptz not null default now()
);

create table if not exists public.butcher (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  name              text not null check (char_length(name) <= 120),
  corte             text not null default 'Otro',
  total_grams       numeric not null check (total_grams > 0),
  grams_per_portion numeric not null check (grams_per_portion > 0),
  remaining_grams   numeric not null check (remaining_grams >= 0),
  date              date not null default current_date,
  added_by          text,
  created_at        timestamptz not null default now()
);

create table if not exists public.wishlist (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) <= 120),
  store        text not null default '',
  price        numeric not null default 0 check (price >= 0),
  link         text not null default '',
  done         boolean not null default false,
  added_by     text,
  created_at   timestamptz not null default now()
);

create table if not exists public.pets (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  name            text not null check (char_length(name) <= 80),
  kind            text not null default 'Perro',
  food_name       text not null default '',
  total_grams     numeric not null check (total_grams >= 0),
  daily_grams     numeric not null check (daily_grams > 0),
  remaining_grams numeric not null check (remaining_grams >= 0),
  date            date not null default current_date,
  auto_daily      boolean not null default false,
  last_auto_date  date not null default current_date,
  added_by        text,
  created_at      timestamptz not null default now()
);

create table if not exists public.activity (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  who          text not null,
  avatar       text,
  action       text not null,
  text         text not null check (char_length(text) <= 300),
  created_at   timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['pantry','shopping','butcher','wishlist','pets','activity'] loop
    execute format('create index if not exists %I on public.%I (household_id, created_at)', t || '_household_idx', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- Funciones auxiliares
create or replace function public.is_household_member(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members where household_id = target and user_id = auth.uid());
$$;

create or replace function public.is_household_owner(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.households where id = target and owner_id = auth.uid());
$$;

create or replace function public.current_display_name()
returns text language sql stable security definer set search_path = public, auth as $$
  select coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    split_part(u.email, '@', 1),
    'Integrante'
  )
  from auth.users u where u.id = auth.uid();
$$;

-- ---------------------------------------------------------------- RPC usadas por la app
-- Crea un hogar y deja a quien lo crea como administrador.
create or replace function public.create_household(household_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  if household_name is null or char_length(trim(household_name)) not between 1 and 80 then
    raise exception 'El nombre del hogar debe tener entre 1 y 80 caracteres.';
  end if;
  insert into public.households (name, owner_id) values (trim(household_name), auth.uid()) returning id into hid;
  insert into public.household_members (household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(public.current_display_name(), 'Integrante'));
  return hid;
end $$;

-- Genera una invitación (solo el administrador). Devuelve el código a compartir.
create or replace function public.invite_household_member(target uuid, invited_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare clean text := lower(trim(invited_email)); tok uuid;
begin
  if not public.is_household_owner(target) then raise exception 'Solo quien administra el hogar puede invitar.'; end if;
  if clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe un correo válido.'; end if;
  if exists (
    select 1 from public.household_members m join auth.users u on u.id = m.user_id
    where m.household_id = target and lower(u.email) = clean
  ) then raise exception 'Esa persona ya es integrante del hogar.'; end if;
  -- Anula invitaciones pendientes anteriores para ese correo.
  update public.household_invitations set expires_at = now()
    where household_id = target and lower(email) = clean and used_at is null and expires_at > now();
  insert into public.household_invitations (household_id, email, invited_by)
    values (target, clean, auth.uid()) returning token into tok;
  return tok;
end $$;

-- Acepta una invitación con el código. Debe usarse con la cuenta del correo invitado.
create or replace function public.accept_household_invitation(invitation_token uuid)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare inv public.household_invitations; my_email text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  select lower(email) into my_email from auth.users where id = auth.uid();
  select * into inv from public.household_invitations where token = invitation_token for update;
  if not found then raise exception 'El código de invitación no existe.'; end if;
  if inv.used_at is not null then raise exception 'Esta invitación ya fue usada.'; end if;
  if inv.expires_at <= now() then raise exception 'Esta invitación venció. Pide una nueva.'; end if;
  if lower(inv.email) <> my_email then
    raise exception 'Esta invitación es para otro correo. Inicia sesión con %.', inv.email;
  end if;
  insert into public.household_members (household_id, user_id, display_name)
    values (inv.household_id, auth.uid(), coalesce(public.current_display_name(), 'Integrante'))
    on conflict (household_id, user_id) do nothing;
  update public.household_invitations set used_at = now(), used_by = auth.uid() where id = inv.id;
  return inv.household_id;
end $$;

-- Cancela una invitación pendiente (solo el administrador).
create or replace function public.revoke_household_invitation(invitation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  select household_id into hid from public.household_invitations where id = invitation_id;
  if hid is null or not public.is_household_owner(hid) then raise exception 'No puedes cancelar esta invitación.'; end if;
  update public.household_invitations set expires_at = now() where id = invitation_id and used_at is null;
end $$;

-- Quita el acceso de un integrante (solo el administrador, nunca a sí mismo).
create or replace function public.remove_household_member(target uuid, member_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_household_owner(target) then raise exception 'Solo quien administra el hogar puede quitar accesos.'; end if;
  if member_id = auth.uid() then raise exception 'No puedes quitarte a ti mismo el acceso.'; end if;
  delete from public.household_members where household_id = target and user_id = member_id;
end $$;

revoke all on function public.create_household(text), public.invite_household_member(uuid, text),
  public.accept_household_invitation(uuid), public.revoke_household_invitation(uuid),
  public.remove_household_member(uuid, uuid) from public, anon;
grant execute on function public.create_household(text), public.invite_household_member(uuid, text),
  public.accept_household_invitation(uuid), public.revoke_household_invitation(uuid),
  public.remove_household_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- Row Level Security
alter table public.households            enable row level security;
alter table public.household_members     enable row level security;
alter table public.household_invitations enable row level security;
alter table public.pantry                enable row level security;
alter table public.shopping              enable row level security;
alter table public.butcher               enable row level security;
alter table public.wishlist              enable row level security;
alter table public.pets                  enable row level security;
alter table public.activity              enable row level security;

drop policy if exists households_select on public.households;
create policy households_select on public.households for select to authenticated using (public.is_household_member(id));
drop policy if exists households_update on public.households;
create policy households_update on public.households for update to authenticated
  using (public.is_household_owner(id)) with check (owner_id = auth.uid());
drop policy if exists households_delete on public.households;
create policy households_delete on public.households for delete to authenticated using (public.is_household_owner(id));

drop policy if exists members_select on public.household_members;
create policy members_select on public.household_members for select to authenticated using (public.is_household_member(household_id));

drop policy if exists invitations_select on public.household_invitations;
create policy invitations_select on public.household_invitations for select to authenticated using (public.is_household_owner(household_id));

do $$
declare t text;
begin
  foreach t in array array['pantry','shopping','butcher','wishlist','pets'] loop
    execute format('drop policy if exists %I on public.%I', t || '_member_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_household_member(household_id)) with check (public.is_household_member(household_id))',
      t || '_member_all', t);
  end loop;
end $$;

drop policy if exists activity_select on public.activity;
create policy activity_select on public.activity for select to authenticated using (public.is_household_member(household_id));
drop policy if exists activity_insert on public.activity;
create policy activity_insert on public.activity for insert to authenticated with check (public.is_household_member(household_id));

grant select, update, delete on public.households to authenticated;
grant select on public.household_members, public.household_invitations to authenticated;
grant select, insert, update, delete on public.pantry, public.shopping, public.butcher, public.wishlist, public.pets to authenticated;
grant select, insert on public.activity to authenticated;
revoke all on public.households, public.household_members, public.household_invitations, public.pantry,
  public.shopping, public.butcher, public.wishlist, public.pets, public.activity from anon;

-- ---------------------------------------------------------------- Tiempo real
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['pantry','shopping','butcher','wishlist','pets','activity'] loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null;
      end;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------- Recordatorios
create table if not exists public.reminders (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  text         text not null check (char_length(text) between 1 and 300),
  due_at       timestamptz,
  done         boolean not null default false,
  added_by     text,
  created_at   timestamptz not null default now()
);
create index if not exists reminders_household_idx on public.reminders (household_id, created_at);
alter table public.reminders enable row level security;
drop policy if exists household_access on public.reminders;
create policy household_access on public.reminders for all to authenticated
  using (public.is_household_member(household_id)) with check (public.is_household_member(household_id));
grant select, insert, update, delete on public.reminders to authenticated;
revoke all on public.reminders from anon;

-- ---------------------------------------------------------------- Caché de precios (barrido cada 10 min)
-- La tabla price_quotes guarda precios públicos de las tiendas. Solo la función del servidor
-- escribe, usando un token secreto (PRICE_SWEEP_TOKEN en Netlify) cuyo hash vive en scraper_config.
create table if not exists public.price_quotes (
  id           uuid primary key default gen_random_uuid(),
  query        text not null,
  store        text not null,
  product_name text,
  price        numeric not null default 0,
  url          text,
  scraped_at   timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index if not exists price_quotes_query_idx on public.price_quotes (query, scraped_at desc);
alter table public.price_quotes enable row level security;
drop policy if exists price_quotes_read on public.price_quotes;
create policy price_quotes_read on public.price_quotes for select to anon, authenticated using (true);
grant select on public.price_quotes to anon, authenticated;

create table if not exists public.scraper_config (
  id int primary key default 1 check (id = 1),
  token_hash text not null -- sha256 hex del token; se inserta aparte, nunca en el repositorio
);
alter table public.scraper_config enable row level security;
revoke all on public.scraper_config from anon, authenticated;
-- Las funciones get_watched_queries y save_price_quotes (security definer, validan el token)
-- están en la migración "price_sweep" del proyecto; solo el rol anon (servidor) puede ejecutarlas.

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['reminders','price_quotes'] loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null;
      end;
    end loop;
  end if;
end $$;

-- ------------------------------------------------------------------ Añadidos posteriores (ya aplicados en el proyecto)
-- pantry: expires_on date, expiry_notified_on date · reminders: notified_at timestamptz
-- purchases (historial de compras, gastos del mes) y push_subscriptions (notificaciones): RLS por hogar / por usuario.
-- price_quotes: list_price numeric (precio normal si hay oferta), promo text.

-- Precios anotados a mano por el hogar (tiendas sin web: 58 Market, Mass, feria...).
create table if not exists public.store_prices (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  store text not null check (char_length(store) between 1 and 40),
  product text not null check (char_length(product) between 1 and 120),
  price numeric not null check (price > 0),
  noted_by text,
  noted_at timestamptz not null default now()
);
alter table public.store_prices enable row level security;
-- Política: solo integrantes del hogar (public.is_household_member(household_id)) leen y escriben.

-- Seguimiento de precios (migraciones "price_tracking" y "price_tracking_money_format", ya aplicadas):
-- tracked_products (producto seguido por el hogar, precio objetivo, pistas de Knasta) y price_points (historial).
-- RLS household_access en ambas. Funciones get_tracked_for_sweep y save_tracked_price: solo el servidor (token),
-- save_tracked_price devuelve los avisos push cuando el precio baja.

-- Intereses del hogar para las ofertas (migración "household_interests", ya aplicada):
-- household_interests (household_id, interests text[], keywords text[]) con RLS household_access.
-- tracked_products admite source 'solotodo' y guarda solotodo_id; el barrido usa get_tracked_for_sweep_v2.

-- País del hogar (migración "household_country"): household_interests.country (código ISO de 2 letras, null = detectar).
-- La caché de precios de otros países usa claves con prefijo ("pe: leche gloria").

-- Asistente y estabilidad (migraciones "household_memory", "block_field_manipulation" y "backup_export", ya aplicadas):
-- household_memory: lo que el hogar pidió recordar al asistente (RLS por hogar, máx. 100 por hogar).
-- Triggers protect_row / protect_tracked / protect_purchase y límites de tamaño contra manipulación de campos.
-- export_backup(token): exportación completa para el respaldo semanal (netlify/functions/respaldo-semanal.mts → Netlify Blobs).


-- "Mi plata" (finanzas personales, privadas por usuario): personal_budget, personal_fixed, personal_goals,
-- personal_moves. RLS owner_only (user_id = auth.uid()) y trigger personal_owner que fija el dueño.
-- Ver migración personal_finance. household_interests.monthly_budget: presupuesto de comida del hogar.

-- ---------------------------------------------------------------- Plata de la casa (migración house_finance)
-- house_finance (presupuesto), house_finance_members (aporte, día y can_view por integrante), house_bills (cuentas fijas/variables)
-- y house_bill_payments (pagos por mes; bill_id null + note 'aporte:<uid>' = aporte recibido).
-- Acceso: can_see_house_finance(hogar) = dueño, o integrante con can_view (por defecto sí). Presupuesto, aportes y permisos: solo el dueño.
