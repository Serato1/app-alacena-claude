// Avatar de una persona: foto propia (enlace) o emoji.
import { SUPABASE_URL } from "../lib/supabase";

export const isPhoto = (v: string | null | undefined): v is string =>
  !!v && v.startsWith(`${SUPABASE_URL}/storage/v1/object/public/avatars/`);

export function Avatar({ value, size = 28, fallback = "🙂" }: { value: string | null | undefined; size?: number; fallback?: string }) {
  if (isPhoto(value)) {
    return (
      <img
        src={value}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", display: "inline-block", verticalAlign: "middle", flexShrink: 0 }}
      />
    );
  }
  return (
    <span style={{ fontSize: Math.round(size * 0.78), lineHeight: 1, display: "inline-block", verticalAlign: "middle" }} aria-hidden="true">
      {value || fallback}
    </span>
  );
}
