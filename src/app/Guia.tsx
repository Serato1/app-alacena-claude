// Guía de Kasa: explicación de cada función, para leer cuando uno quiera (Más → Guía, o "¿Cómo funciona?" en cada sección).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { C } from "../lib/alacena";

export type GuideTopicId =
  | "empezar"
  | "lista"
  | "despensa"
  | "precios"
  | "ofertas"
  | "plata-casa"
  | "gastos-fijos"
  | "compras"
  | "mia"
  | "automatico"
  | "asistente"
  | "extras"
  | "ajustes"
  | "privacidad"
  | "bloqueo";

type Topic = { id: GuideTopicId; emoji: string; title: string; summary: string; where: string; body: ReactNode };

const Steps = ({ items }: { items: ReactNode[] }) => (
  <ol style={{ margin: "6px 0 10px", paddingLeft: 20, lineHeight: 1.55 }}>
    {items.map((x, i) => (
      <li key={i} style={{ marginBottom: 4 }}>
        {x}
      </li>
    ))}
  </ol>
);
const Tip = ({ children }: { children: ReactNode }) => (
  <div style={{ background: C.greenSoft, borderRadius: 12, padding: "8px 10px", fontSize: 13, lineHeight: 1.45, margin: "6px 0 10px" }}>💡 {children}</div>
);
const H = ({ children }: { children: ReactNode }) => <div style={{ fontWeight: 800, fontSize: 14, margin: "12px 0 2px" }}>{children}</div>;

const TOPICS: Topic[] = [
  {
    id: "empezar",
    emoji: "🏡",
    title: "Primeros pasos: tu hogar y tu familia",
    summary: "Qué es un hogar, cómo invitar a tu familia y cambiar de hogar.",
    where: "Más → Hogares e invitaciones",
    body: (
      <>
        <p>Kasa funciona por <b>hogar</b>: todo lo que se anota (lista, despensa, cuentas de la casa) lo ven en tiempo real los integrantes de ese hogar. Puedes pertenecer a más de uno (por ejemplo, tu casa y la de tus papás) y cambiar tocando el nombre del hogar arriba.</p>
        <H>Invitar a alguien</H>
        <Steps items={["Ve a Más → Hogares e invitaciones.", "Escribe el correo de la persona y toca Invitar.", "Le llega un enlace; al entrar con ese correo queda en tu hogar."]} />
        <Tip>Quien crea el hogar lo administra: puede invitar, quitar integrantes y decidir quién ve las cuentas de la casa.</Tip>
        <H>Arriba a la derecha</H>
        <p>“En vivo” significa que estás conectado y los cambios de tu familia aparecen al instante. Tu foto o emoji lleva a Más.</p>
      </>
    ),
  },
  {
    id: "lista",
    emoji: "🛒",
    title: "Lista de compras",
    summary: "Anotar lo que falta, habituales, compartir por WhatsApp y modo súper.",
    where: "Pestaña Lista",
    body: (
      <>
        <Steps
          items={[
            "Escribe lo que falta y toca agregar. Si ya hay en la despensa, Kasa te avisa para que no compres de más.",
            "Tus habituales aparecen como botones: un toque y quedan en la lista.",
            "En el súper, marca cada cosa al echarla al carro. Lo que marcas como comprado pasa solo a la despensa y queda registrado como gasto del hogar.",
            "“Compartir la lista por WhatsApp” la manda como texto a quien vaya a comprar.",
          ]}
        />
        <Tip>El “Modo súper” deja la pantalla lista para ir echando cosas al carro con un toque mientras compras; al terminar, todo pasa a la despensa.</Tip>
      </>
    ),
  },
  {
    id: "despensa",
    emoji: "🥫",
    title: "Despensa",
    summary: "Lo que tienen en casa, cantidades, vencimientos y carnes por porción.",
    where: "Pestaña Despensa",
    body: (
      <>
        <p>Es el inventario de la casa. Se llena sola con lo que compran desde la lista o con las boletas escaneadas, y también puedes agregar a mano.</p>
        <Steps
          items={[
            "Toca un producto para cambiar la cantidad o la fecha en que vence.",
            "Cuando algo se acaba, bájalo a cero; también puedes decirle al asistente “se acabó el café” y lo anota en la lista.",
            "En “🥩 Carnes por porción” registras una compra de carne y Kasa la divide en porciones para el mes; vas sacando de a una.",
          ]}
        />
        <Tip>En Inicio verás avisos de lo que está por acabarse o por vencer.</Tip>
      </>
    ),
  },
  {
    id: "precios",
    emoji: "💲",
    title: "Precios: buscar y dónde conviene",
    summary: "Comparar supermercados en vivo, buscar con foto o código de barras.",
    where: "Pestaña Precios → 🔍 Buscar / 📍 Dónde",
    body: (
      <>
        <Steps
          items={[
            "🔍 Buscar: escribe un producto (o elige uno de tu lista) y ve su precio en cada supermercado, del más barato al más caro.",
            "📷 Tomar foto o 🏷️ Escanear código: apunta al producto y Kasa lo busca por ti.",
            "📍 Dónde: Kasa calcula en qué supermercado te sale más barata toda tu lista.",
          ]}
        />
        <Tip>Los precios se actualizan solos cada pocos minutos.</Tip>
      </>
    ),
  },
  {
    id: "ofertas",
    emoji: "🔥",
    title: "Ofertas y seguimiento de precios",
    summary: "Descuentos elegidos para tu hogar y avisos cuando algo baja.",
    where: "Precios → 🔥 Ofertas / 📈 Sigo",
    body: (
      <>
        <H>🔥 Ofertas</H>
        <p>Elige qué te interesa (tecnología, hogar, ropa…) y Kasa te muestra descuentos de internet de esos temas. Si una oferta coincide con algo de tu lista o tus deseos, te avisa.</p>
        <H>📈 Sigo (seguimiento)</H>
        <Steps items={["En una búsqueda de precios, toca seguir un producto.", "Kasa guarda su precio día a día y te dice si sube o baja.", "Cuando baja, lo verás destacado en Inicio y en 📈 Sigo."]} />
      </>
    ),
  },
  {
    id: "plata-casa",
    emoji: "🏠",
    title: "Plata de la casa: presupuesto y aportes",
    summary: "Cuánto pone cada uno, el presupuesto del mes, lo que queda y quién lo ve.",
    where: "Plata → 🏠 De la casa → 📋 Presupuesto",
    body: (
      <>
        <p>Aquí se lleva la plata que comparten en la casa.</p>
        <p>Para anotar algo al toque (feria, súper, gas…), usa el botón <b>“➕ Anotar gasto de la casa”</b>: pones el monto y eliges de qué cuenta sale.</p>
        <H>Para empezar (lo hace quien administra el hogar)</H>
        <Steps
          items={[
            "Toca “Ajustar” y anota el presupuesto del mes (ej: $900.000).",
            "Anota cuánto pone cada uno y qué día (ej: Jesús $600.000 y Samira $300.000, el último día del mes).",
            "Agrega las cuentas de la casa: las fijas (arriendo, luz…) y las variables (súper, feria…).",
          ]}
        />
        <H>Qué muestra</H>
        <p>
          <b>Queda del presupuesto</b>: lo que falta por gastar este mes. <b>Cuentas planificadas</b>: la suma de todas las cuentas. <b>Colchón</b>: lo que sobra entre el presupuesto y las cuentas (si sale “Faltan”, las cuentas
          suman más que el presupuesto).
        </p>
        <H>Aportes</H>
        <p>Cuando alguien pone su parte, toca el círculo junto a su nombre. Así todos saben quién ya aportó este mes.</p>
        <H>🔒 Quién puede ver</H>
        <p>Quien administra el hogar elige qué integrantes ven estas cuentas (por defecto, todos). Quien no tenga acceso no ve nada. Solo el administrador cambia el presupuesto, los aportes y los permisos; los demás con acceso pueden anotar pagos.</p>
        <Tip>Usa las flechas ‹ › para ver meses anteriores y comparar.</Tip>
      </>
    ),
  },
  {
    id: "gastos-fijos",
    emoji: "📌",
    title: "Gastos fijos y variables de la casa",
    summary: "Detalle de cada cuenta, marcar pagada, qué falta pagar, vencimientos y pagos parciales.",
    where: "Plata → 🏠 De la casa → 📋 Presupuesto",
    body: (
      <>
        <H>📌 Gastos fijos (arriendo, gastos comunes, luz, agua, internet…)</H>
        <Steps
          items={[
            "Toca “+ Agregar”, ponle nombre, monto, el día que vence, con qué se paga y un detalle (n° de cliente, dónde se paga…).",
            "Cuando la paguen, toca el círculo ○ y queda ✓ Pagada, con quién la pagó y cuándo.",
            "Arriba ves “✓ Pagado” y “⏳ Falta pagar” con los montos, y la lista se separa en “Falta pagar” y “Pagadas”.",
            "Si una cuenta está por vencer sale en amarillo; si ya venció, en rojo.",
            "Toca el nombre de la cuenta para ver su detalle, anotar un pago de otro monto (pago parcial) o editarla.",
            "¿Este mes llegó más o menos? En el detalle toca “✏️ Cambiar” y pon el monto de este mes: solo cambia ese mes y los demás siguen con el habitual. Al lado verás “habitual $…”.",
          ]}
        />
        <Tip>Cada mes empieza con todas las fijas sin pagar: así siempre sabes qué falta.</Tip>
        <H>📊 Gastos variables (súper, feria, pasajes, mascotas…)</H>
        <Steps
          items={[
            "Tienen un tope al mes. Cada vez que gastan, toquen “+ Anotar” y escriban cuánto. Si un mes necesitan más o menos, cambien el tope solo de ese mes con “✏️ Cambiar”.",
            "La barra muestra cuánto llevan y cuánto queda; se pone amarilla cerca del tope y roja si se pasan.",
            "Si marcas “Sumar solas las compras”, lo que registran en la lista, el modo súper o las boletas se suma automáticamente.",
          ]}
        />
      </>
    ),
  },
  {
    id: "compras",
    emoji: "🧾",
    title: "Compras del súper y boletas",
    summary: "Análisis de lo que compran: en qué se gasta, gastos hormiga y consejos para ahorrar.",
    where: "Plata → 🏠 De la casa → 🛒 Compras del súper",
    body: (
      <>
        <p>Se arma solo con lo que marcan como comprado y con las boletas escaneadas.</p>
        <Steps
          items={[
            "🧾 Escanear boleta: saca una foto a la boleta y Kasa anota cada producto con su precio.",
            "Ves cuánto llevan gastado, qué es necesario y qué son gustos, y los productos que más pesaron.",
            "🐜 Gastos hormiga: cosas chicas que se repiten y suman mucho al año.",
            "Consejos de ahorro: dónde estaba más barato lo que compraron y cuánto se podría ahorrar.",
          ]}
        />
      </>
    ),
  },
  {
    id: "mia",
    emoji: "👛",
    title: "Mía: tu plata personal (privada)",
    summary: "Tu sueldo, lo que te queda libre, gastos, categorías, cuentas y ahorros.",
    where: "Plata → 👛 Mía",
    body: (
      <>
        <p>
          🔒 <b>Solo tú la ves.</b> Nadie más del hogar, ni el administrador, puede ver esta parte.
        </p>
        <H>Configurarla</H>
        <Steps
          items={[
            "Anota tu sueldo y cuánto pones para la casa (monto fijo o un % del sueldo). Kasa calcula lo que te queda libre.",
            "Si tu sueldo cambia de un mes a otro, marca “Mi sueldo cambia” y cada mes anota el de ese mes. Mientras no lo anotes, Kasa calcula con el habitual (dice “estimado”).",
          ]}
        />
        <H>Día a día</H>
        <Steps
          items={[
            "“Te queda” es lo libre que te queda este mes, y cuánto puedes gastar por día.",
            "💸 Gasto, 🐷 Ahorrar y 💵 Ingreso anotan movimientos al toque. Si pagaste en efectivo, elige “💵 Efectivo” en “¿Con qué pagaste?”.",
            "📊 Resumen: tus gastos fijos personales y en qué gastas. Cada gasto fijo tiene monto, día de vencimiento, con qué lo pagas y un detalle; arriba ves “✓ Pagado” y “⏳ Falta pagar”. Toca el círculo al pagarlo, o toca el nombre para cambiar el monto solo de este mes, pagar otro monto o editarlo.",
            "🧾 Movimientos: todo lo del mes. 🔁 es una transferencia, 📧 llegó solo del correo, 📄 de una cartola.",
            "💳 Cuentas: tus tarjetas y cuentas, cuánto tiene cada una y para qué la usas (personal, casa, ahorro…). Los gastos de una cuenta “de la casa” no se descuentan de lo tuyo.",
            "🐷 Ahorros: crea metas y guarda plata en ellas. Si te sobra a fin de mes, Kasa te ofrece guardarlo.",
          ]}
        />
      </>
    ),
  },
  {
    id: "automatico",
    emoji: "📧",
    title: "Movimientos automáticos del banco y cartolas",
    summary: "Que tus compras y transferencias se anoten solas (opcional y con tu permiso).",
    where: "Plata → Mía → 💳 Cuentas",
    body: (
      <>
        <p>Es opcional: cada persona decide si lo activa. Kasa nunca pide la clave de tu banco.</p>
        <H>📧 Correo del banco</H>
        <Steps
          items={[
            "Toca “Correo del banco”, lee qué se lee y qué se guarda, y marca “Autorizo”.",
            "Si quieres, marca también leer cartolas y comprobantes PDF adjuntos.",
            "Copia el programa que te da Kasa, pégalo en script.google.com con tu cuenta de Gmail y ejecuta “configurar” (los pasos salen en pantalla).",
            "Desde ahí, cada compra, transferencia o abono que te avise tu banco aparece solo en Mía con 📧. La primera vez se trae el último mes.",
          ]}
        />
        <p>Cada movimiento queda en la tarjeta o cuenta correcta: Kasa la reconoce por el banco y los últimos 4 dígitos. Si es una tarjeta que aún no tienes en 💳 Cuentas, la crea sola (después puedes cambiarle el nombre o el uso).</p>
        <p>En “Correo del banco” ves si funciona: “✓ Revisado hace X min”. Si dice “⚠️ Falta un paso”, el programa todavía no corre en tu Gmail: reinstálalo y ejecuta “configurar”.</p>
        <H>🔎 Tú decides qué es cada movimiento</H>
        <p>Todo lo que Kasa detecta queda “por revisar”. En el Resumen de Mía aparece un aviso: tócalo y elige para cada uno <b>💸 Gasto mío</b> (con su categoría), <b>📌 Pago de un gasto fijo</b>, <b>💵 Ingreso</b> o <b>🔁 No cuenta</b> (por ejemplo, plata que te pidieron pasar a otra cuenta o un traspaso entre tus cuentas). También puedes tocar cualquier movimiento después para cambiarlo.</p>
        <Tip>Marca “Hacer siempre esto con …” y Kasa lo recordará para esa persona o comercio. Lo ves y lo borras en 💳 Cuentas → 🧠 Lo que Kasa recuerda.</Tip>
        <H>📌 Tarjeta para pagos fijos</H>
        <p>Si en 💳 Cuentas marcas una tarjeta como <b>“Pagos fijos”</b>, cada pago detectado en ella se compara con tus gastos fijos: si el monto calza, queda marcado como pagado solo. Con una cuenta de uso <b>“Gastos de la casa”</b> pasa lo mismo con las cuentas fijas de la casa.</p>
        <H>📱 Notificaciones del celular</H>
        <p>El aviso del banco llega antes al celular. En Android, la app gratuita MacroDroid le pasa a Kasa las notificaciones de las apps de tu banco que elijas. En iPhone, Atajos puede enviar los pagos con Apple Pay y los SMS del banco. Si llegan correo y notificación del mismo pago, se anota una sola vez. Los pasos están en 💳 Cuentas → 📱 Notificaciones del celular.</p>
        <Tip>Las transferencias que te hacen quedan como ingreso, no como gasto. Las que van entre tus propias cuentas no se cuentan.</Tip>
        <H>📄 Subir cartola</H>
        <p>Descarga la cartola desde tu banco (PDF, foto o CSV) y súbela. La IA lee los movimientos y tú eliges cuáles guardar. Los repetidos no se duplican. Si el PDF tiene clave, sube una captura de pantalla.</p>
        <H>Desactivar</H>
        <p>En “Correo del banco” → Desactivar. Deja de funcionar al instante; lo ya anotado se mantiene.</p>
      </>
    ),
  },
  {
    id: "asistente",
    emoji: "✨",
    title: "Asistente con IA",
    summary: "Háblale o escríbele: busca precios, cambia listas, crea recordatorios.",
    where: "Botón ✨ en cualquier pantalla",
    body: (
      <>
        <Steps
          items={[
            "Toca ✨ y escribe o dicta lo que necesites.",
            "Ejemplos: “se acabó el café”, “¿dónde está más barato el aceite?”, “recuérdame pagar la luz el 5”, “avísame si baja la freidora”.",
            "También puedes mandarle una foto (un producto, una boleta).",
          ]}
        />
        <Tip>Si le cuentas cosas del hogar (“somos vegetarianos”), las recuerda. Las ves y borras en Más → Lo que Kasa recuerda.</Tip>
      </>
    ),
  },
  {
    id: "extras",
    emoji: "🐾",
    title: "Mascotas, deseos y actividad",
    summary: "Comida de mascotas, lista de deseos e historial del hogar.",
    where: "Más",
    body: (
      <>
        <p>
          <b>🐾 Mascotas</b>: anota cuánta comida tienen y cuánto comen; Kasa te dice para cuántos días alcanza.
        </p>
        <p>
          <b>⭐ Deseos</b>: cosas para comprar más adelante. Si aparecen en oferta, te avisamos.
        </p>
        <p>
          <b>📋 Actividad del hogar</b>: quién agregó, compró o quitó cada cosa.
        </p>
      </>
    ),
  },
  {
    id: "ajustes",
    emoji: "⚙️",
    title: "Notificaciones, tema e instalar la app",
    summary: "Avisos, modo oscuro, sonidos y tener Kasa como app en el celular.",
    where: "Más",
    body: (
      <>
        <p>
          <b>🔔 Notificaciones</b>: actívalas en Más para recibir los recordatorios y avisos de Kasa en tu celular.
        </p>
        <p>
          <b>Tema</b>: claro, oscuro o automático. <b>Sonidos</b>: puedes apagarlos.
        </p>
        <H>Instalar en el celular</H>
        <p>iPhone: en Safari toca Compartir → “Agregar a pantalla de inicio”. Android: en Chrome toca ⋮ → “Instalar app”. Así se abre como una app y funciona sin señal.</p>
      </>
    ),
  },
  {
    id: "bloqueo",
    emoji: "🔐",
    title: "Bloqueo con Face ID, huella o PIN",
    summary: "Que Kasa pida desbloqueo para abrirse en tu celular o computador.",
    where: "Más → 🔐 Bloqueo de la app",
    body: (
      <>
        <p>Así, aunque alguien tome tu celular desbloqueado, no puede abrir Kasa. Se activa <b>en cada dispositivo</b> por separado (tu celular, tu computador…).</p>
        <Steps
          items={[
            "Ve a Más → 🔐 Bloqueo de la app.",
            "Toca “Usar Face ID / huella” (en computador, Windows Hello o Touch ID) y confirma. Si tu dispositivo no tiene, elige “Usar un PIN de Kasa”.",
            "Recomendado: agrega un PIN de respaldo por si Face ID o la huella fallan.",
            "Elige cuándo pedirlo al volver: apenas sales, o después de 1, 5 o 15 minutos. Al abrir Kasa desde cero siempre se pide.",
          ]}
        />
        <Tip>Tu rostro o huella nunca salen del dispositivo: Kasa solo recibe la confirmación. Si te equivocas 10 veces con el PIN, se cierra la sesión en ese dispositivo (tus datos no se pierden).</Tip>
        <p>¿Olvidaste el PIN? En la pantalla de bloqueo toca “¿No puedes entrar? Cerrar sesión” y vuelve a entrar con tu correo.</p>
      </>
    ),
  },
  {
    id: "privacidad",
    emoji: "🔒",
    title: "Privacidad y seguridad",
    summary: "Quién ve qué, y qué se guarda.",
    where: "Más → Privacidad y condiciones",
    body: (
      <>
        <p>
          <b>Del hogar</b> (lista, despensa, compras): lo ven los integrantes del hogar. <b>Cuentas de la casa</b>: el administrador y a quienes él dé acceso. <b>Mía</b>: solo tú.
        </p>
        <p>Estas reglas las aplica el servidor, no la app: aunque alguien manipule la app, no puede ver lo que no le corresponde. Kasa no vende tus datos ni tiene publicidad, y nunca pide claves del banco.</p>
      </>
    ),
  },
];

export function Guia({ initial }: { initial?: GuideTopicId | null }) {
  const [open, setOpen] = useState<GuideTopicId | null>(initial ?? null);
  const [q, setQ] = useState("");
  const refs = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => {
    if (initial) setTimeout(() => refs.current.get(initial)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }, [initial]);
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const list = q.trim() ? TOPICS.filter((t) => norm(`${t.title} ${t.summary} ${t.where}`).includes(norm(q.trim()))) : TOPICS;
  return (
    <div>
      <input className="ala-input" placeholder="🔍 Buscar en la guía (ej: luz, aporte, cartola)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: "100%", boxSizing: "border-box", marginBottom: 12 }} />
      <div className="ala-menu-group">
        {list.map((t) => {
          const isOpen = open === t.id || !!q.trim();
          return (
            <div key={t.id} ref={(el) => void (el ? refs.current.set(t.id, el) : refs.current.delete(t.id))} style={{ borderTop: `1px solid ${C.border}`, scrollMarginTop: 80 }}>
              <button
                onClick={() => setOpen(open === t.id ? null : t.id)}
                aria-expanded={isOpen}
                style={{ display: "flex", width: "100%", gap: 12, alignItems: "center", padding: "12px 14px", border: "none", background: "transparent", color: C.text, cursor: "pointer", textAlign: "left" }}
              >
                <span style={{ fontSize: 24 }}>{t.emoji}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 800, fontSize: 15 }}>{t.title}</span>
                  <span style={{ display: "block", fontSize: 12.5, color: C.textMuted }}>{t.summary}</span>
                </span>
                <span style={{ color: C.textMuted, transform: isOpen ? "rotate(90deg)" : "none", transition: "transform .15s" }}>›</span>
              </button>
              {isOpen && (
                <div style={{ padding: "0 16px 14px 16px", fontSize: 14, lineHeight: 1.55 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.green, marginBottom: 4 }}>📍 Dónde: {t.where}</div>
                  {t.body}
                </div>
              )}
            </div>
          );
        })}
        {list.length === 0 && <div style={{ padding: 16, color: C.textMuted, fontSize: 14 }}>No encontré nada con “{q}”. Prueba con otra palabra o pregúntale al asistente ✨.</div>}
      </div>
    </div>
  );
}
