import { api } from "@/lib/api"

// Passkeys (WebAuthn). The server speaks base64url; the browser API speaks ArrayBuffers.

const enc = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

const dec = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))

/** Browsers only offer passkeys on HTTPS pages (and on localhost). */
export const passkeysSupported = () =>
  typeof window !== "undefined" && window.isSecureContext && typeof window.PublicKeyCredential !== "undefined"

/** The browser throws NotAllowedError both when the user cancels and when no passkey matches. */
function explain(e: unknown): Error {
  if (e instanceof DOMException && e.name === "NotAllowedError")
    return new Error("No passkey was used – the request was cancelled or timed out.")
  if (e instanceof DOMException && e.name === "InvalidStateError")
    return new Error("This device already has a passkey for this dashboard.")
  return e instanceof Error ? e : new Error(String(e))
}

export async function registerPasskey(password: string, name: string) {
  const o = await api<{
    challenge: string
    rp_id: string
    rp_name: string
    user_id: string
    user_name: string
    exclude: string[]
  }>("POST", "/api/passkeys/options", { password })
  let cred: PublicKeyCredential | null
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        challenge: dec(o.challenge),
        rp: { id: o.rp_id, name: o.rp_name },
        user: { id: dec(o.user_id), name: o.user_name, displayName: "wgdash admin" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        excludeCredentials: o.exclude.map((id) => ({ type: "public-key" as const, id: dec(id) })),
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        attestation: "none",
        timeout: 120_000,
      },
    })) as PublicKeyCredential | null
  } catch (e) {
    throw explain(e)
  }
  if (!cred) throw new Error("No passkey was created.")
  const r = cred.response as AuthenticatorAttestationResponse
  await api("POST", "/api/passkeys", {
    name,
    challenge: o.challenge,
    client_data: enc(r.clientDataJSON),
    attestation: enc(r.attestationObject),
  })
}

export async function signInWithPasskey() {
  const o = await api<{ challenge: string; rp_id: string; credential_ids: string[] }>(
    "POST",
    "/api/login/passkey/options",
  )
  let cred: PublicKeyCredential | null
  try {
    cred = (await navigator.credentials.get({
      publicKey: {
        challenge: dec(o.challenge),
        rpId: o.rp_id,
        allowCredentials: o.credential_ids.map((id) => ({ type: "public-key" as const, id: dec(id) })),
        userVerification: "required",
        timeout: 120_000,
      },
    })) as PublicKeyCredential | null
  } catch (e) {
    throw explain(e)
  }
  if (!cred) throw new Error("No passkey was used.")
  const r = cred.response as AuthenticatorAssertionResponse
  await api("POST", "/api/login/passkey", {
    challenge: o.challenge,
    id: enc(cred.rawId),
    client_data: enc(r.clientDataJSON),
    authenticator_data: enc(r.authenticatorData),
    signature: enc(r.signature),
  })
}
