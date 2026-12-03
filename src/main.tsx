import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./theme.css";
import { applyTheme, loadTheme } from "./lib/theme";

applyTheme(loadTheme());
import { AuthGate } from "./auth/AuthGate";
import { MainApp } from "./app/MainApp";
const Privacidad = lazy(() => import("./pages/Legal").then((m) => ({ default: m.Privacidad })));
const Terminos = lazy(() => import("./pages/Legal").then((m) => ({ default: m.Terminos })));
import { ErrorBoundary } from "./components/ErrorBoundary";

function Root() {
  const path = window.location.pathname.replace(/\/+$/, "");
  if (path === "/privacidad")
    return (
      <Suspense fallback={null}>
        <Privacidad />
      </Suspense>
    );
  if (path === "/terminos")
    return (
      <Suspense fallback={null}>
        <Terminos />
      </Suspense>
    );
  return <AuthGate>{(householdId, session) => <MainApp householdId={householdId} session={session} key={`${session.user.id}:${householdId}`} />}</AuthGate>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);

// Instala el service worker para que la app funcione como PWA (solo en producción).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => {
        // Al volver a la app (iPhone la deja abierta en segundo plano), busca si hay versión nueva.
        let last = Date.now();
        const check = () => {
          if (document.visibilityState === "visible" && Date.now() - last > 30_000) {
            last = Date.now();
            void reg.update().catch(() => undefined);
          }
        };
        document.addEventListener("visibilitychange", check);
        window.addEventListener("focus", check);
      })
      .catch(() => undefined);
    // Cuando se instala una versión nueva, recarga una vez para mostrarla (no en la primera instalación).
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      window.location.reload();
    });
  });
}
