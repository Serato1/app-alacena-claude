// Bloqueo de la app en este dispositivo: Face ID / huella / Windows Hello / clave del dispositivo (WebAuthn),
// o un PIN de Kasa si el dispositivo no tiene desbloqueo propio. Se guarda solo en este dispositivo.

export type LockMethod = "bio" | "pin";
/** Minutos fuera de la app antes de pedir desbloqueo (0 = apenas sales). */
export type LockAfter = 0 | 1 | 5 | 15;
export type LockConfig = {
  method: LockMethod;
  after: LockAfter;
  credId?: string;
  publicKey?: string;
  alg?: number;
  pinHash?: string;
  pinSalt?: string;
  createdAt: number;
};

const key = (uid: string) => `kasa-bloqueo:${uid}`;
const failKey = (uid: string) => `kasa-bloqueo-fallos:${uid}`;
export const LOCK_EVENT = "kasa-bloqueo-cambio";

export function getLock(uid: string): LockConfig | null {
  try {
    const raw = localStorage.getItem(key(uid));
    return raw ? (JSON.parse(raw) as LockConfig) : null;
  } catch {
    return null;
  }
}
export function saveLock(uid: string, c: LockConfig | null) {
  try {
    if (c) localStorage.setItem(key(uid), JSON.stringify(c));
    else localStorage.removeItem(key(uid));
    localStorage.removeItem(failKey(uid));
  } catch {
    /* sin almacenamiento */
  }
  window.dispatchEvent(new Event(LOCK_EVENT));
}

// ---------------------------------------------------------------- utilidades
const b64u = (buf: ArrayBuffer | Uint8Array) => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64u = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
};
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

// ---------------------------------------------------------------- Face ID / huella (WebAuthn)
export async function bioAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** Nombre amigable del desbloqueo de este dispositivo. */
export function bioName(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return "Face ID / Touch ID";
  if (/Macintosh/.test(ua)) return "Touch ID";
  if (/Android/.test(ua)) return "huella o rostro";
  if (/Windows/.test(ua)) return "Windows Hello";
  return "el desbloqueo del dispositivo";
}

export async function registerBio(uid: string, after: LockAfter): Promise<LockConfig> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: rand(32),
      rp: { name: "Kasa", id: location.hostname },
      user: { id: rand(16), name: "Kasa · bloqueo", displayName: "Bloqueo de Kasa" },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60_000,
      attestation: "none",
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelado");
  const resp = cred.response as AuthenticatorAttestationResponse;
  const pk = typeof resp.getPublicKey === "function" ? resp.getPublicKey() : null;
  const alg = typeof resp.getPublicKeyAlgorithm === "function" ? resp.getPublicKeyAlgorithm() : undefined;
  const c: LockConfig = { method: "bio", after, credId: b64u(cred.rawId), publicKey: pk ? b64u(pk) : undefined, alg, createdAt: Date.now() };
  void uid;
  return c;
}

/** Convierte una firma ECDSA en formato DER al formato r||s que usa WebCrypto. */
function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  let i = 2;
  if (der[1] & 0x80) i += der[1] & 0x7f;
  const read = () => {
    i++; // 0x02
    const len = der[i++];
    let v = der.slice(i, i + len);
    i += len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = read();
  const s = read();
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}

export async function unlockBio(c: LockConfig): Promise<boolean> {
  if (!c.credId) return false;
  const challenge = rand(32);
  const a = (await navigator.credentials.get({
    publicKey: { challenge, allowCredentials: [{ type: "public-key", id: fromB64u(c.credId) }], userVerification: "required", timeout: 60_000, rpId: location.hostname },
  })) as PublicKeyCredential | null;
  if (!a || b64u(a.rawId) !== c.credId) return false;
  const r = a.response as AuthenticatorAssertionResponse;
  const authData = new Uint8Array(r.authenticatorData);
  const clientData = new Uint8Array(r.clientDataJSON);
  const cd = JSON.parse(new TextDecoder().decode(clientData)) as { type: string; challenge: string; origin: string };
  if (cd.type !== "webauthn.get" || cd.challenge !== b64u(challenge) || cd.origin !== location.origin) return false;
  // Bit UV: el dispositivo verificó a la persona (rostro, huella o clave).
  if (!(authData[32] & 0x04)) return false;
  if (!c.publicKey) return true;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", clientData));
  const signed = new Uint8Array(authData.length + hash.length);
  signed.set(authData, 0);
  signed.set(hash, authData.length);
  const sig = new Uint8Array(r.signature);
  try {
    if (c.alg === -257) {
      const k = await crypto.subtle.importKey("spki", fromB64u(c.publicKey), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
      return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", k, sig, signed);
    }
    const k = await crypto.subtle.importKey("spki", fromB64u(c.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, derToRaw(sig), signed);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- PIN
async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 210_000, hash: "SHA-256" }, base, 256);
  return b64u(bits);
}
export async function makePinLock(pin: string, after: LockAfter, base?: LockConfig | null): Promise<LockConfig> {
  const salt = rand(16);
  return { ...(base ?? {}), method: base?.method ?? "pin", after, pinHash: await hashPin(pin, salt), pinSalt: b64u(salt), createdAt: base?.createdAt ?? Date.now() };
}

export type PinResult = { ok: true } | { ok: false; waitMs: number; left: number; wipe: boolean };
const MAX_FAILS = 10;
export function pinWait(uid: string): number {
  try {
    const f = JSON.parse(localStorage.getItem(failKey(uid)) || "null") as { n: number; until: number } | null;
    return f ? Math.max(0, f.until - Date.now()) : 0;
  } catch {
    return 0;
  }
}
export async function checkPin(uid: string, c: LockConfig, pin: string): Promise<PinResult> {
  if (!c.pinHash || !c.pinSalt) return { ok: false, waitMs: 0, left: 0, wipe: false };
  if (pinWait(uid) > 0) return { ok: false, waitMs: pinWait(uid), left: 0, wipe: false };
  if ((await hashPin(pin, fromB64u(c.pinSalt))) === c.pinHash) {
    try {
      localStorage.removeItem(failKey(uid));
    } catch {
      /* nada */
    }
    return { ok: true };
  }
  let n = 1;
  try {
    n = ((JSON.parse(localStorage.getItem(failKey(uid)) || "null") as { n: number } | null)?.n ?? 0) + 1;
  } catch {
    /* nada */
  }
  // Después de 5 fallos hay que esperar (cada vez más); con 10 se cierra la sesión en este dispositivo.
  const waitMs = n >= 5 ? Math.min(15 * 60_000, 30_000 * 2 ** (n - 5)) : 0;
  try {
    localStorage.setItem(failKey(uid), JSON.stringify({ n, until: Date.now() + waitMs }));
  } catch {
    /* nada */
  }
  return { ok: false, waitMs, left: Math.max(0, MAX_FAILS - n), wipe: n >= MAX_FAILS };
}
