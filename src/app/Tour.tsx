// Recorrido de bienvenida: se muestra la primera vez y se puede volver a ver desde "Más".
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { activeCountry } from "../lib/country";
import { play } from "../lib/sound";

const KEY = "kasa-recorrido-v2"; // v2: Plata de la casa, Mía y Guía

export function tourPending(): boolean {
  try {
    return !localStorage.getItem(KEY);
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* sin almacenamiento */
  }
}

type Slide = { emoji: string; title: string; text: string; tip: string; bg: string };

export function Tour({ onClose, name, onGuide }: { onClose: () => void; name: string | null; onGuide?: () => void }) {
  const c = activeCountry();
  const slides: Slide[] = [
    {
      emoji: "🏡",
      title: name ? `¡Hola, ${name}! Te damos la bienvenida a Kasa` : "¡Te damos la bienvenida a Kasa!",
      text: "Tu casa, tus compras y tu ahorro en un solo lugar. Todo se comparte en tiempo real con tu familia.",
      tip: "Invita a tu familia desde Más → Hogares e invitaciones.",
      bg: "linear-gradient(160deg, #14b8a6, #0f766e)",
    },
    {
      emoji: "🛒",
      title: "Lista y despensa",
      text: "Anota lo que falta y Kasa te avisa si ya lo tienes en casa. Al marcarlo como comprado, pasa solo a la despensa.",
      tip: "Toca tus habituales para agregarlos con un toque, o comparte la lista por WhatsApp.",
      bg: "linear-gradient(160deg, #3b82f6, #1e3a8a)",
    },
    {
      emoji: "💸",
      title: "Precios y ofertas",
      text: `Compara precios en vivo en los supermercados de ${c.name} ${c.flag}, mira ofertas elegidas para tu hogar y sigue un producto para saber cuándo conviene comprarlo.`,
      tip: "En Precios → 🔥 Ofertas elige lo que te interesa: tecnología, hogar, ropa…",
      bg: "linear-gradient(160deg, #f97316, #e11d48)",
    },
    {
      emoji: "🏠",
      title: "La plata de la casa",
      text: "En Plata → De la casa anotan el presupuesto, cuánto pone cada uno y los gastos fijos (arriendo, luz, agua…). Marcan cada cuenta al pagarla y ven al tiro qué falta pagar y cuánto queda.",
      tip: "Quien administra el hogar elige quién puede ver estas cuentas.",
      bg: "linear-gradient(160deg, #10b981, #065f46)",
    },
    {
      emoji: "👛",
      title: "Tu plata, solo tuya",
      text: "En Plata → Mía llevas tu sueldo (aunque cambie cada mes), lo que te queda libre, tus gastos, tarjetas y metas de ahorro. Si quieres, tus compras del banco se anotan solas.",
      tip: "🔒 “Mía” solo la ves tú. Nadie más del hogar puede verla.",
      bg: "linear-gradient(160deg, #ec4899, #9d174d)",
    },
    {
      emoji: "✨",
      title: "Tu asistente con IA",
      text: "Háblale o escríbele como a una persona: “¿dónde está más barato el aceite?”, “se acabó el café”, “avísame si baja la freidora”.",
      tip: "Toca el botón ✨ en cualquier pantalla.",
      bg: "linear-gradient(160deg, #8b5cf6, #4c1d95)",
    },
    {
      emoji: "📖",
      title: "¿Dudas? Está todo en la Guía",
      text: "Cada función de Kasa está explicada paso a paso en la Guía. Puedes volver a leerla cuando quieras.",
      tip: "Está en Más → 📖 Guía de Kasa. Y en Más → 🔐 Bloqueo de la app puedes protegerla con Face ID, huella o PIN.",
      bg: "linear-gradient(160deg, #0ea5e9, #075985)",
    },
  ];
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  const close = () => {
    markSeen();
    play("tap");
    onClose();
  };
  const go = (n: number) => {
    if (n < 0) return;
    if (n >= slides.length) return close();
    play("tap");
    setI(n);
  };
  const s = slides[i];

  return createPortal(
    <div
      className="ala-tour"
      role="dialog"
      aria-modal="true"
      aria-label="Recorrido de bienvenida"
      style={{ background: s.bg }}
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (start == null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (dx < -50) go(i + 1);
        if (dx > 50) go(i - 1);
      }}
    >
      <button className="ala-tour-skip" onClick={close}>
        Saltar
      </button>
      <div className="ala-tour-body" key={i}>
        <div className="ala-tour-emoji">{s.emoji}</div>
        <h2>{s.title}</h2>
        <p>{s.text}</p>
        <div className="ala-tour-tip">💡 {s.tip}</div>
        {i === slides.length - 1 && onGuide && (
          <button
            className="ala-press"
            onClick={() => {
              close();
              onGuide();
            }}
            style={{ marginTop: 16, border: "2px solid rgba(255,255,255,.8)", background: "transparent", color: "#fff", borderRadius: 14, padding: "10px 18px", fontWeight: 800, fontSize: 15, cursor: "pointer" }}
          >
            📖 Abrir la guía ahora
          </button>
        )}
      </div>
      <div className="ala-tour-foot">
        <div className="ala-tour-dots" aria-hidden="true">
          {slides.map((_, k) => (
            <span key={k} className={k === i ? "is-on" : ""} />
          ))}
        </div>
        <button className="ala-tour-next ala-press" onClick={() => go(i + 1)}>
          {i === slides.length - 1 ? "Empezar" : "Siguiente"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
