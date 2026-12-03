/** Logo de Kasa (casita con una K sobre fondo verde azulado). */
export function Logo({ size = 40, rounded = true }: { size?: number; rounded?: boolean }) {
  return (
    <img
      src="/logo.svg?v=4"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      style={{ borderRadius: rounded ? size * 0.22 : 0, display: "block", flexShrink: 0 }}
    />
  );
}
