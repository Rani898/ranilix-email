// Passkeys (WebAuthn): sign in with Face ID, a fingerprint or Windows Hello instead of a password.
// The device keeps the private key; we store only the public key and check a signature on every sign-in.
// Registration uses attestation "none" (we trust the device's own check, like most sites).
const CHALLENGE_MS = 5 * 60 * 1000;
const enc = new TextEncoder();

const b64u = {
  encode: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  decode: (s) => { const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); },
};
const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest("SHA-256", data));
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// Minimal CBOR decoder (enough for WebAuthn attestation objects and COSE keys).
function cbor(bytes) {
  let p = 0;
  const len = (ai) => {
    if (ai < 24) return ai;
    if (ai === 24) return bytes[p++];
    if (ai === 25) { const v = (bytes[p] << 8) | bytes[p + 1]; p += 2; return v; }
    if (ai === 26) { const v = ((bytes[p] << 24) >>> 0) + ((bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]); p += 4; return v; }
    throw new Error("cbor_len");
  };
  const item = () => {
    const b = bytes[p++]; const mt = b >> 5; const ai = b & 31;
    if (mt === 0) return len(ai);
    if (mt === 1) return -1 - len(ai);
    if (mt === 2) { const n = len(ai); const v = bytes.slice(p, p + n); p += n; return v; }
    if (mt === 3) { const n = len(ai); const v = new TextDecoder().decode(bytes.slice(p, p + n)); p += n; return v; }
    if (mt === 4) { const n = len(ai); return Array.from({ length: n }, item); }
    if (mt === 5) { const n = len(ai); const m = new Map(); for (let i = 0; i < n; i++) { const k = item(); m.set(k, item()); } return m; }
    if (mt === 7) { if (ai === 20) return false; if (ai === 21) return true; if (ai === 22) return null; }
    throw new Error("cbor_type");
  };
  const value = item();
  return { value, end: p };
}

function parseAuthData(ad) {
  const flags = ad[32];
  const counter = ((ad[33] << 24) >>> 0) + ((ad[34] << 16) | (ad[35] << 8) | ad[36]);
  const out = { rpIdHash: ad.slice(0, 32), up: !!(flags & 1), uv: !!(flags & 4), counter };
  if (flags & 64) {
    const idLen = (ad[53] << 8) | ad[54];
    out.credId = ad.slice(55, 55 + idLen);
    out.cose = cbor(ad.slice(55 + idLen)).value;
  }
  return out;
}

// COSE public key → JWK that WebCrypto can import.
function coseToJwk(cose) {
  const kty = cose.get(1); const alg = cose.get(3);
  if (kty === 2 && alg === -7) return { alg, jwk: { kty: "EC", crv: "P-256", x: b64u.encode(cose.get(-2)), y: b64u.encode(cose.get(-3)), ext: true } };
  if (kty === 3 && alg === -257) return { alg, jwk: { kty: "RSA", n: b64u.encode(cose.get(-1)), e: b64u.encode(cose.get(-2)), alg: "RS256", ext: true } };
  throw new Error("unsupported_key");
}

// ES256 signatures come DER-encoded; WebCrypto wants the raw 64-byte r||s.
function derToRaw(der) {
  let p = 2; if (der[1] & 0x80) p += der[1] & 0x7f;
  const part = () => { p++; const n = der[p++]; let v = der.slice(p, p + n); p += n; while (v.length > 32 && v[0] === 0) v = v.slice(1); const o = new Uint8Array(32); o.set(v, 32 - v.length); return o; };
  const r = part(); const s = part(); const out = new Uint8Array(64); out.set(r); out.set(s, 32); return out;
}

async function verifySig(alg, jwk, signature, data) {
  if (alg === -7) {
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, derToRaw(signature), data);
  }
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data);
}

const rpId = (env) => env.PASSKEY_RP_ID || env.MAIL_DOMAIN;
const origins = (env) => String(env.PASSKEY_ORIGINS || `https://${env.MAIL_DOMAIN},https://www.${env.MAIL_DOMAIN}`).split(",").map((s) => s.trim());

async function newChallenge(env, userId, kind) {
  const challenge = b64u.encode(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM passkey_challenges WHERE expires_at < ?").bind(Date.now()),
    env.DB.prepare("INSERT INTO passkey_challenges (challenge, user_id, kind, expires_at) VALUES (?, ?, ?, ?)").bind(challenge, userId, kind, Date.now() + CHALLENGE_MS),
  ]);
  return challenge;
}

/** Checks clientDataJSON and uses up its challenge (once only). */
async function checkClientData(env, clientDataB64, type, kind, userId) {
  const raw = b64u.decode(clientDataB64);
  const cd = JSON.parse(new TextDecoder().decode(raw));
  if (cd.type !== type) throw new Error("bad_type");
  if (!origins(env).includes(cd.origin)) throw new Error("bad_origin");
  const row = await env.DB.prepare("DELETE FROM passkey_challenges WHERE challenge = ? AND kind = ? AND expires_at > ? RETURNING user_id").bind(cd.challenge, kind, Date.now()).first();
  if (!row) throw new Error("bad_challenge");
  if (userId != null && row.user_id !== userId) throw new Error("bad_challenge");
  return raw;
}

/** Routes for a signed-in user: list / add / remove passkeys. */
export async function passkeyUserRoute(req, env, path, user, h) {
  const { json, HttpError, readJson, log } = h;
  if (path === "/api/passkeys" && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, name, created_at, last_used FROM passkeys WHERE user_id = ? ORDER BY created_at DESC").bind(user.id).all();
    return json({ passkeys: results.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsed: r.last_used })) });
  }
  if (path === "/api/passkeys/register/options" && req.method === "POST") {
    const { results } = await env.DB.prepare("SELECT id FROM passkeys WHERE user_id = ?").bind(user.id).all();
    if (results.length >= 10) throw new HttpError(400, "You already have 10 passkeys.", "passkey_limit");
    return json({
      challenge: await newChallenge(env, user.id, "register"),
      rp: { id: rpId(env), name: "Ranilix" },
      user: { id: b64u.encode(enc.encode(String(user.id))), name: user.email, displayName: user.email },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      attestation: "none",
      timeout: CHALLENGE_MS,
      excludeCredentials: results.map((r) => ({ type: "public-key", id: r.id })),
    });
  }
  if (path === "/api/passkeys/register" && req.method === "POST") {
    const { id, clientDataJSON, attestationObject, name } = await readJson(req);
    try {
      await checkClientData(env, clientDataJSON, "webauthn.create", "register", user.id);
      const att = cbor(b64u.decode(attestationObject)).value;
      const ad = parseAuthData(att.get("authData"));
      if (!eq(ad.rpIdHash, await sha256(enc.encode(rpId(env))))) throw new Error("bad_rp");
      if (!ad.up || !ad.uv || !ad.credId) throw new Error("no_uv");
      const credId = b64u.encode(ad.credId);
      if (credId !== id) throw new Error("bad_id");
      const { alg, jwk } = coseToJwk(ad.cose);
      await env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, alg, counter, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(credId, user.id, JSON.stringify(jwk), alg, ad.counter, String(name || "").slice(0, 60) || null, Date.now()).run();
    } catch (e) {
      console.error("passkey register", e.message);
      throw new HttpError(400, "Couldn't add this passkey.", "passkey_failed");
    }
    log("security", "🔐 נוסף מפתח גישה (Face ID)", { "כתובת": user.email, "מכשיר": String(name || "") });
    return json({ ok: true });
  }
  const m = path.match(/^\/api\/passkeys\/([A-Za-z0-9_-]{8,400})$/);
  if (m && req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM passkeys WHERE id = ? AND user_id = ?").bind(m[1], user.id).run();
    log("security", "🗑️ הוסר מפתח גישה", { "כתובת": user.email });
    return json({ ok: true });
  }
  return null;
}

/** Public routes: start and finish a passkey sign-in. Returns the user id on success. */
export async function passkeyLoginOptions(env) {
  return { challenge: await newChallenge(env, null, "login"), rpId: rpId(env), userVerification: "required", timeout: CHALLENGE_MS };
}

export async function passkeyLoginVerify(env, body) {
  const { id, clientDataJSON, authenticatorData, signature } = body || {};
  const pk = await env.DB.prepare("SELECT * FROM passkeys WHERE id = ?").bind(String(id || "")).first();
  if (!pk) throw new Error("unknown_key");
  const cdRaw = await checkClientData(env, clientDataJSON, "webauthn.get", "login", null);
  const adRaw = b64u.decode(authenticatorData);
  const ad = parseAuthData(adRaw);
  if (!eq(ad.rpIdHash, await sha256(enc.encode(rpId(env))))) throw new Error("bad_rp");
  if (!ad.up || !ad.uv) throw new Error("no_uv");
  const data = new Uint8Array(adRaw.length + 32); data.set(adRaw); data.set(await sha256(cdRaw), adRaw.length);
  if (!(await verifySig(pk.alg, JSON.parse(pk.public_key), b64u.decode(signature), data))) throw new Error("bad_sig");
  // A counter that goes backwards means a cloned key (synced passkeys always send 0).
  if (ad.counter !== 0 && ad.counter <= pk.counter) throw new Error("counter");
  await env.DB.prepare("UPDATE passkeys SET counter = ?, last_used = ? WHERE id = ?").bind(ad.counter, Date.now(), pk.id).run();
  return pk.user_id;
}
