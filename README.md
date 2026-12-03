# Kasa

*Tu casa, tus compras, tu ahorro.* (Antes "Mi Alacena".)

App para organizar la despensa y las compras de la casa. Funciona en el celular (se instala como app), tablet y computador.
Cada persona entra con **su propia cuenta** y cada hogar tiene **su despensa privada**. Para compartir un hogar se invita por correo.

**Stack:** Vite + React + TypeScript · Supabase (login, base de datos, tiempo real) · funciones serverless en Vercel (`/api`).

## Qué hace

| Sección | Qué incluye |
|---|---|
| **Inicio** | Resumen: productos, lo que se está acabando, total estimado de la próxima compra, últimos movimientos. |
| **Despensa** | Alacena por categorías con búsqueda y filtros, y **Carnicería** (divide la carne en porciones y descuenta al usar). |
| **Compras** | **Mi lista**: anotas lo que hay que comprar y te dice si **ya hay o no en la despensa** (también detecta productos parecidos). Subes o bajas cantidades y el **total se recalcula al instante**. Marcar como comprado lo pasa a la despensa. <br>**Precios**: escribes algo general ("papel higiénico") y ves **opciones** de varias marcas y tamaños de Líder, Tottus, Jumbo, Santa Isabel, aCuenta y Unimarc, ordenadas por precio por kilo, litro, metro o unidad. Marca **ofertas** (-%, precio anterior), promociones y **packs convenientes**; se actualizan solas y marcan si subieron o bajaron. También puedes **anotar precios** de tiendas sin web (58 Market, Mass, feria) y los ve todo el hogar. <br>**Dónde**: compara tu lista completa entre supermercados y te dice dónde conviene. |
| **Ofertas** | Ofertas de Descuentos Rata, Knasta (Falabella, Paris, Ripley, Mercado Libre…) y SoloTodo (tecnología y electro: precio bajo su promedio de 30 días). Cada hogar elige sus intereses y marcas, y ve primero “Para ti”. |
| **Seguimiento de precios** | Sigues un producto y la app revisa su precio cada hora: gráfico, mínimo/máximo, si conviene comprar o esperar, si podría bajar, precio objetivo, aviso al celular cuando baja y comparación con otras marcas. |
| **Hogar** | **Mascotas** (comida restante, días que alcanza, descuento diario automático), **Deseos** y **Actividad** (quién hizo qué). |
| **Hogares** | Crear varios hogares, invitar con código (WhatsApp / copiar), aceptar invitaciones, quitar accesos. |

Extras: cámara para escanear códigos de barras (nombre desde Open Food Facts) o reconocer productos por foto (IA, opcional),
sonidos y vibración, PWA instalable que abre sin conexión, todo sincronizado en tiempo real entre dispositivos.

## Países

El país se **detecta automáticamente** al entrar (por la conexión a internet; si no, por la zona horaria del celular). Define la moneda y las fuentes:

- 🇨🇱 Chile: Líder, Tottus, Jumbo, Santa Isabel, aCuenta, Unimarc, Descuentos Rata, Knasta y SoloTodo.
- 🇦🇷 Argentina, 🇵🇪 Perú, 🇨🇴 Colombia, 🇲🇽 México, 🇧🇷 Brasil, 🇨🇷 Costa Rica, 🇬🇹 Guatemala, 🇵🇦 Panamá, 🇸🇻 El Salvador,
  🇭🇳 Honduras, 🇳🇮 Nicaragua y 🇩🇴 República Dominicana: supermercados con catálogo público (ver `shared/countries.ts`).
- 🇻🇪 Venezuela, 🇺🇾 Uruguay, 🇪🇨 Ecuador, 🇧🇴 Bolivia y 🇵🇾 Paraguay: moneda local, aún sin tiendas conectadas.

## Asistente (el "cerebro" de Kasa)

- Memoria del hogar (Más → Lo que Kasa recuerda), resumen del día, conversación que se recuerda en el teléfono.
- Busca precios y ofertas en vivo, compara la lista completa, responde gastos del mes y arma planes de comidas.
- Lee fotos: boletas (registra compras con precios), refrigerador (recetas) y productos.
- Usa Google Gemini gratis: intenta un modelo más inteligente y, si está saturado, uno rápido.

## Estabilidad

- Copia local de los datos: la app abre al instante y funciona sin señal.
- Respaldo semanal automático (Netlify Blobs, 8 semanas).
- Pantallas cargadas bajo demanda (app más liviana).

## Probar en local

```bash
npm install
npm run dev
```

Abre http://localhost:5173. Por defecto usa el proyecto de Supabase de `.env.production`. Para otro proyecto, copia
`.env.example` a `.env.local` y completa los valores. `npm run dev` también atiende `/api/*`, así que los precios funcionan en local.

## Publicada en Netlify

La app está publicada en **https://mi-alacena-app.netlify.app** (proyecto `mi-alacena-app` en Netlify).
Las funciones de `/api` corren con `netlify/functions/*.mts`, que reutilizan el mismo código de `api/`.
Para volver a publicar: Netlify → proyecto → Deploys, o conecta este repositorio en Netlify para que publique solo en cada cambio.

## Desplegar en Vercel (alternativa)

1. Importa este repositorio en [vercel.com/new](https://vercel.com/new). Detecta Vite solo; no hay que cambiar nada.
2. (Opcional) En **Settings → Environment Variables** agrega `ANTHROPIC_API_KEY` para activar "Tomar foto".
   Sin ella, la app funciona igual y el escáner de código de barras sigue disponible.
3. Deploy. Las funciones de `/api` corren en São Paulo (`gru1`) para estar cerca de las tiendas chilenas.

### Importante: permitir el nuevo dominio en Supabase

En Supabase → **Authentication → URL Configuration**:

- **Site URL**: la dirección final de la app (por ejemplo `https://mi-alacena.vercel.app`).
- **Redirect URLs**: agrega esa misma dirección y `http://localhost:5173` para probar en local.

Sin esto, el enlace del correo y el botón de Google no devuelven a la app.

## Base de datos

`supabase/schema.sql` describe todas las tablas, funciones e invitaciones con Row Level Security. Tu proyecto actual
**ya tiene** este esquema; el archivo sirve para crear un proyecto nuevo desde cero (SQL Editor → pegar → Run) o como referencia.

Cómo funciona la privacidad:

- Cada tabla está protegida por RLS: solo los integrantes de un hogar pueden leer o modificar sus datos.
- Una invitación es un código de un solo uso, ligado a un correo, que vence en 7 días; el administrador puede cancelarla.
- Solo quien administra el hogar puede invitar o quitar accesos.

## Notas sobre los precios

Los precios se consultan en las tiendas en línea de cada cadena (no en la sucursal) y se guardan 5 minutos en el servidor.
Son "mejor esfuerzo": si una tienda cambia su web o bloquea la consulta, la app lo indica y ofrece un enlace directo para
buscar en esa tienda. Líder se consulta con la misma consulta que usa su web (`server/lider-query.ts`); si Líder la cambia,
el servidor intenta una copia actualizada. Unimarc hoy bloquea las consultas desde servidores.
