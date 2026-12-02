import { Component, type ReactNode } from "react";

/** Si algo falla al dibujar una pantalla, muestra un aviso con botón para recargar en vez de una pantalla en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Mi Alacena:", error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, background: "#f4f6f5", fontFamily: "Inter, system-ui, sans-serif" }}>
        <div style={{ maxWidth: 360, textAlign: "center" }}>
          <div style={{ fontSize: 40 }}>🫙</div>
          <h1 style={{ fontSize: 22, margin: "10px 0 6px" }}>Algo no salió bien</h1>
          <p style={{ color: "#64706c", fontSize: 15, margin: "0 0 18px" }}>Tus datos están guardados. Recarga la app para seguir.</p>
          <button
            onClick={() => window.location.reload()}
            style={{ border: "none", background: "#0f766e", color: "#fff", borderRadius: 14, padding: "13px 22px", fontWeight: 800, fontSize: 15, cursor: "pointer" }}
          >
            Recargar
          </button>
        </div>
      </div>
    );
  }
}
