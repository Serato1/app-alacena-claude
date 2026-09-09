# Alacena — lista para desplegar

Reconstrucción completa del proyecto (antes solo tenías la pantalla de autenticación). Ahora es un
proyecto **Vite + React + TypeScript + Supabase** estándar — más simple de desplegar tú solo que el
original en TanStack Start.

## Qué incluye

- App completa: alacena, lista de compras, carnicería (por porciones), mascotas (ración diaria con
  descuento automático), deseos, actividad del hogar.
- Autenticación real con Supabase (email + contraseña).
- Datos compartidos en tiempo real entre todos los miembros del hogar (Supabase Realtime).
- Escáner de código de barras con la cámara (busca el nombre real del producto en Open Food Facts).
- Buscador de precios en Líder, Jumbo, Santa Isabel y Unimarc.
- Instalable como app (PWA): ícono, pantalla completa, funciona sin conexión para lo último visto.
- Row Level Security en la base de datos: nadie puede ver ni editar los datos de un hogar ajeno.

## 1. Instalar y probar en local

```bash
npm install
cp .env.example .env   # completa con tus llaves de Supabase (paso 2)
npm run dev
```

## 2. Crear el proyecto en Supabase

1. Crea un proyecto en [supabase.com/dashboard](https://supabase.com/dashboard).
2. **SQL Editor** → pega y ejecuta todo `supabase/schema.sql`.
3. **Authentication → Providers** → habilita Email/Password. Si quieres que la gente entre de
   inmediato sin confirmar correo, desactiva "Confirm email" (útil mientras pruebas).
4. **Project Settings → API** → copia `Project URL` y `anon public key` a tu `.env`:
   ```env
   VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=TU_ANON_KEY
   ```

## 3. Desplegar en Vercel (recomendado)

1. Sube esta carpeta a un repositorio de GitHub.
2. En [vercel.com](https://vercel.com) → **Add New Project** → importa el repo. Vercel detecta Vite
   automáticamente.
3. En **Settings → Environment Variables** agrega `VITE_SUPABASE_URL` y
   `VITE_SUPABASE_PUBLISHABLE_KEY` con los mismos valores de tu `.env`.
4. Deploy. La carpeta `/api` se despliega sola como función serverless — no necesitas configurar nada
   extra para el buscador de precios.

Netlify también funciona (build command `npm run build`, publish directory `dist`), pero las funciones
serverless en `/api` requieren mover `api/precios.ts` a `netlify/functions/` con su propio formato si
prefieres esa plataforma.

## 4. Invitar a alguien más a tu hogar

Todos los que crean cuenta reciben automáticamente su propio hogar. Para compartirlo con tu pareja o
familia, en **SQL Editor** de Supabase:

```sql
select invite_member('TU-HOUSEHOLD-ID', 'correo-de-la-otra-persona@ejemplo.com');
```

(esa persona ya debe tener una cuenta creada en la app). Puedes encontrar tu `household_id` en la tabla
`household_members` del **Table Editor**.

## Cosas importantes que debes saber

- **El buscador de precios es "mejor esfuerzo", no garantizado.** Jumbo, Santa Isabel y Unimarc
  corren sobre la misma plataforma (VTEX) y expone una API de búsqueda pública que uso desde el
  servidor — es una técnica común y razonablemente estable. Líder usa una plataforma distinta y es
  más frágil: si Líder no devuelve resultados, no es un bug, es que su sitio cambió. No pude probar
  estos endpoints contra los sitios reales desde este entorno (mi sandbox no tiene salida a esos
  dominios), así que **pruébalo apenas despliegues** y avísame si algún supermercado no trae
  resultados para ajustar ese scraper puntual.
- **El escáner de cámara necesita HTTPS** (Vercel te lo da gratis) y permiso de cámara del navegador.
- **Nunca subas tu `.env` a GitHub** — ya está en `.gitignore`. Y nunca uses la `service_role key` de
  Supabase en el frontend; solo la `anon public key`.
- Los datos de cada hogar viven como un solo bloque JSON (`households.app_data`). Es simple y
  funciona muy bien para una familia. Si más adelante quieres reportes o consultas más finas (ej.
  "gasto en carne este mes"), el siguiente paso natural es separar `pantry`, `shopping`, `butcher`,
  etc. en tablas propias — puedo ayudarte con eso cuando lo necesites.
