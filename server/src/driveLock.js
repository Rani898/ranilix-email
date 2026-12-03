// Password-locked Drive folders. The server enforces it: without a valid unlock token nothing inside a
// locked folder (or its sub-folders) can be listed, opened, downloaded, linked, moved or deleted.
// The browser sends unlock tokens in the X-Drive-Unlock header; a token lasts 30 minutes.
const UNLOCK_MS = 30 * 60 * 1000;
const ITER = 100_000;
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

async function hashPw(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: ITER }, key, 256));
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/** Locked folders among `id` and everything above it. */
export async function lockedChain(env, userId, id) {
  if (!id) return [];
  const { results } = await env.DB.prepare(
    `WITH RECURSIVE chain(id, parent_id, depth) AS (
       SELECT id, parent_id, 0 FROM drive_files WHERE id = ? AND user_id = ?
       UNION ALL SELECT f.id, f.parent_id, c.depth + 1 FROM drive_files f JOIN chain c ON f.id = c.parent_id WHERE c.depth < 40)
     SELECT l.folder_id, f.name FROM chain JOIN drive_folder_locks l ON l.folder_id = chain.id JOIN drive_files f ON f.id = l.folder_id`,
  ).bind(Number(id), userId).all();
  return results;
}

/** Folder ids this request has unlocked (from the X-Drive-Unlock header). */
export async function unlockedSet(env, req, userId) {
  const tokens = (req.headers.get("X-Drive-Unlock") || "").split(",").map((t) => t.trim()).filter((t) => /^[a-f0-9]{40}$/.test(t)).slice(0, 30);
  if (!tokens.length) return new Set();
  const { results } = await env.DB.prepare(`SELECT folder_id FROM drive_unlocks WHERE user_id = ? AND expires_at > ? AND token IN (${tokens.map(() => "?").join(",")})`)
    .bind(userId, Date.now(), ...tokens).all();
  return new Set(results.map((r) => r.folder_id));
}

export function makeGuard(env, req, userId, HttpError) {
  let unlocked = null;
  const isOpen = async (folderId) => (unlocked ??= await unlockedSet(env, req, userId)).has(folderId);
  /** Throws 423 drive_locked if `id` or any folder above it is locked and not unlocked. */
  const guard = async (id) => {
    for (const l of await lockedChain(env, userId, id)) {
      if (!(await isOpen(l.folder_id))) throw new HttpError(423, "This folder is locked.", "drive_locked", { folder: String(l.folder_id), name: l.name });
    }
  };
  /** Same, for every locked folder inside a list of ids (deleting a folder that holds locked ones). */
  const guardInside = async (ids) => {
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      const { results } = await env.DB.prepare(`SELECT l.folder_id, f.name FROM drive_folder_locks l JOIN drive_files f ON f.id = l.folder_id WHERE l.folder_id IN (${part.map(() => "?").join(",")})`).bind(...part).all();
      for (const l of results) if (!(await isOpen(l.folder_id))) throw new HttpError(423, "This folder is locked.", "drive_locked", { folder: String(l.folder_id), name: l.name });
    }
  };
  return { guard, guardInside, isOpen };
}

/** POST /:id/lock {password} · POST /:id/unlock {password} · DELETE /:id/lock {password} */
export async function lockRoute(req, env, item, kind, user, h, guard) {
  const { HttpError, json, readJson, rateLimit, randomHex, log } = h;
  if (!item.is_folder) throw new HttpError(400, "Only folders can be locked.", "drive_lock_folder");
  const { password } = await readJson(req);
  const pw = typeof password === "string" ? password : "";
  const row = await env.DB.prepare("SELECT salt, hash FROM drive_folder_locks WHERE folder_id = ?").bind(item.id).first();

  if (kind === "lock" && req.method === "POST") {
    if (row) throw new HttpError(409, "This folder is already locked.", "drive_lock_exists");
    if (pw.length < 4 || pw.length > 200) throw new HttpError(400, "Use at least 4 characters.", "drive_lock_short");
    await guard(item.id);
    const salt = randomHex(16);
    await env.DB.prepare("INSERT INTO drive_folder_locks (folder_id, user_id, salt, hash, created_at) VALUES (?, ?, ?, ?, ?)").bind(item.id, user.id, salt, await hashPw(pw, salt), Date.now()).run();
    log("drive", "🔒 תיקייה ננעלה בסיסמה", { "משתמש": user.email, "תיקייה": item.name });
    return json({ ok: true, locked: true });
  }
  if (!row) throw new HttpError(400, "This folder isn't locked.", "drive_lock_none");
  await rateLimit(env, `drive:unlock:${user.id}:${item.id}`, 10, 15 * 60 * 1000);
  if (!same(await hashPw(pw, row.salt), row.hash)) throw new HttpError(403, "Wrong folder password.", "drive_lock_wrong");

  if (kind === "unlock" && req.method === "POST") {
    const token = randomHex(20);
    const expiresAt = Date.now() + UNLOCK_MS;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM drive_unlocks WHERE expires_at < ?").bind(Date.now()),
      env.DB.prepare("INSERT INTO drive_unlocks (token, user_id, folder_id, expires_at) VALUES (?, ?, ?, ?)").bind(token, user.id, item.id, expiresAt),
    ]);
    return json({ token, expiresAt });
  }
  if (kind === "lock" && req.method === "DELETE") {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM drive_folder_locks WHERE folder_id = ?").bind(item.id),
      env.DB.prepare("DELETE FROM drive_unlocks WHERE folder_id = ?").bind(item.id),
    ]);
    log("drive", "🔓 הוסרה נעילה מתיקייה", { "משתמש": user.email, "תיקייה": item.name });
    return json({ ok: true, locked: false });
  }
  return null;
}
