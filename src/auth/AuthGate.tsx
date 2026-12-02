import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { supabase, supabaseConfigured } from "../lib/supabase";
import { errorMessage } from "../lib/alacena";
import { Logo } from "../components/Logo";
import { HouseholdGate } from "./HouseholdGate";

type Render = (householdId: string, session: Session) => ReactNode;

/** Muestra el login hasta que haya sesión; luego entrega el control a HouseholdGate. */
export function AuthGate({ children }: { children: Render }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabaseConfigured) {
      setReady(true);
      return;
    }
    let alive = true;
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      if (alive) {
        setSession(s);
        setReady(true);
      }
    });
    supabase.auth
      .getSession()
      .then(({ data: d, error: e }) => {
        if (!alive) return;
        if (e) setError(errorMessage(e));
        setSession(d.session);
        setReady(true);
      })
      .catch((e) => {
        if (alive) {
          setError(errorMessage(e));
          setReady(true);
        }
      });
    // Muestra errores devueltos por el enlace de inicio de sesión (p. ej. enlace vencido).
    const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
    const desc = params.get("error_description");
    if (desc) setError(desc.replace(/\+/g, " "));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  if (!supabaseConfigured) {
    return (
      <AuthCard>
        <h1>Falta configurar Supabase</h1>
        <p>
          Define <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> en tu archivo <code>.env</code> o en
          las variables de entorno de Vercel, y vuelve a desplegar.
        </p>
      </AuthCard>
    );
  }
  if (!ready) {
    return (
      <AuthCard>
        <p role="status">Preparando tu hogar…</p>
      </AuthCard>
    );
  }
  if (!session) return <Login initialError={error} />;
  return (
    <HouseholdGate session={session} key={session.user.id}>
      {children}
    </HouseholdGate>
  );
}

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <main className="ha-page">
      <section className="ha-card">
        <div className="ha-brand">
          <Logo size={34} />
          <span>Mi Alacena</span>
        </div>
        {children}
      </section>
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Login({ initialError }: { initialError: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [sent, setSent] = useState(false);

  async function signIn(google: boolean) {
    setBusy(true);
    setError("");
    setSent(false);
    try {
      const redirectTo = window.location.origin + "/";
      const res = google
        ? await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } })
        : await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo } });
      if (res.error) throw res.error;
      if (!google) setSent(true);
    } catch (e) {
      const msg = errorMessage(e);
      const status = (e as { status?: number })?.status;
      setError(
        status === 429 || /rate limit|too many|security purposes/i.test(msg)
          ? "Se enviaron muchos correos en poco tiempo. Espera unos minutos o entra con Google, que es inmediato."
          : msg,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard>
      <span className="ha-eyebrow">CADA CASA, SU PROPIO ESPACIO</span>
      <h1>Tu hogar, más organizado.</h1>
      <p>Comparte la despensa y las compras con quienes tú elijas. Cada hogar mantiene su inventario privado.</p>
      <button className="ha-button ha-secondary" disabled={busy} onClick={() => void signIn(true)}>
        <GoogleIcon /> Continuar con Google
      </button>
      <div className="ha-divider">o usa tu correo</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void signIn(false);
        }}
      >
        <label htmlFor="login-email">Correo electrónico</label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@correo.com"
        />
        <button className="ha-button" disabled={busy}>
          <Mail size={18} />
          {busy ? "Conectando…" : "Recibir enlace para entrar"}
          {!busy && <ArrowRight size={18} />}
        </button>
      </form>
      {sent && (
        <p className="ha-success" role="status">
          Revisa tu correo y abre el enlace para entrar. También puedes revisar la carpeta de spam.
        </p>
      )}
      {error && (
        <p className="ha-error" role="alert">
          {error}
        </p>
      )}
      <div className="ha-note">
        <ShieldCheck size={18} />
        <span>Una cuenta por persona. Sin contraseñas compartidas.</span>
      </div>
      <div className="ha-legal">
        <a href="/privacidad">Política de privacidad</a>
        <span aria-hidden="true">·</span>
        <a href="/terminos">Condiciones del servicio</a>
      </div>
    </AuthCard>
  );
}
