// Full ban: blocks a person's IP addresses, browser id and computer fingerprint, not just the account.
// Every API request is checked, including sign-up and log-in, so new accounts from the same place fail too.
// IPv6 addresses are banned by their /64 block, because home IPv6 addresses rotate inside it.
// Values that admins also use are never banned, so the admin can't lock themself out.

const ID_RE = /^[a-z0-9]{16,64}$/;

export function normIp(ip) {
  const s = String(ip || "").trim().toLowerCase();
  if (!s || s === "local") return "";
  if (!s.includes(":")) return s;
  // Expand "::" and keep the first 4 groups (the /64 network).
  const [head, tail = ""] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Browser id and computer fingerprint the site sends with every request ("X-Rx-Id: <device>.<fingerprint>"). */
export function clientMarks(req) {
  const [dev = "", fp = "", hw = ""] = String(req.headers.get("X-Rx-Id") || "").toLowerCase().split(".");
  return { device: ID_RE.test(dev) ? dev : "", fp: ID_RE.test(fp) ? fp : "", hw: ID_RE.test(hw) ? hw : "" };
}

// Small per-isolate cache so a burst of requests doesn't hit the database every time.
const cache = new Map();
const CACHE_MS = 30 * 1000;

/** True when this request comes from a banned IP, browser or computer. */
export async function isBanned(env, req) {
  const ip = normIp(req.headers.get("CF-Connecting-IP"));
  const { device, fp, hw } = clientMarks(req);
  const key = `${ip}|${device}|${fp}|${hw}`;
  const hit = cache.get(key);
  if (hit && hit.at > Date.now() - CACHE_MS) return hit.banned;
  let banned = false;
  try {
    const row = await env.DB.prepare(
      "SELECT 1 FROM bans WHERE (kind = 'ip' AND value = ?) OR (kind = 'device' AND value = ?) OR (kind = 'fp' AND value = ?) OR (kind = 'hw' AND value = ?) LIMIT 1",
    ).bind(ip || "-", device || "-", fp || "-", hw || "-").first();
    banned = !!row;
  } catch { /* table missing before setup: nobody is banned */ }
  if (cache.size > 5000) cache.clear();
  cache.set(key, { banned, at: Date.now() });
  return banned;
}

/** Remember which browser / computer a signed-in user uses (at most once an hour per value). */
export async function noteMarks(env, req, userId) {
  const { device, fp, hw } = clientMarks(req);
  const now = Date.now();
  for (const [kind, value] of [["device", device], ["fp", fp], ["hw", hw]]) {
    if (!value) continue;
    try {
      await env.DB.prepare(`INSERT INTO device_marks (user_id, kind, value, last_seen) VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, kind, value) DO UPDATE SET last_seen = excluded.last_seen WHERE device_marks.last_seen < ?`)
        .bind(userId, kind, value, now, now - 3600 * 1000).run();
    } catch { /* not important */ }
  }
}

// Everything known about a group of users: IPs (log-ins + sign-up), browser ids, fingerprints.
async function marksOf(env, ids) {
  if (!ids.length) return { ip: new Set(), device: new Set(), fp: new Set(), hw: new Set() };
  const q = ids.map(() => "?").join(",");
  const [sess, signup, marks] = await Promise.all([
    env.DB.prepare(`SELECT ip FROM device_sessions WHERE user_id IN (${q})`).bind(...ids).all(),
    env.DB.prepare(`SELECT ip, device_id FROM signup_meta WHERE user_id IN (${q})`).bind(...ids).all().catch(() => ({ results: [] })),
    env.DB.prepare(`SELECT kind, value FROM device_marks WHERE user_id IN (${q})`).bind(...ids).all().catch(() => ({ results: [] })),
  ]);
  const out = { ip: new Set(), device: new Set(), fp: new Set(), hw: new Set() };
  for (const r of [...sess.results, ...signup.results]) { const ip = normIp(r.ip); if (ip) out.ip.add(ip); }
  for (const r of signup.results) if (r.device_id) out.device.add(r.device_id);
  for (const r of marks.results) out[r.kind]?.add(r.value);
  return out;
}

// The person behind an account = the account plus every address linked to it.
async function groupOf(env, userId) {
  const own = await env.DB.prepare("SELECT owner_id FROM account_owners WHERE user_id = ?").bind(userId).first();
  const owner = own?.owner_id || userId;
  const { results } = await env.DB.prepare("SELECT ? AS id UNION SELECT user_id FROM account_owners WHERE owner_id = ?").bind(owner, owner).all();
  return [...new Set([userId, ...results.map((r) => r.id)])];
}

async function adminIds(env, isAdmin) {
  const names = String(env.ADMIN_USERS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!names.length) return [];
  const { results } = await env.DB.prepare(`SELECT id, username FROM users WHERE username IN (${names.map(() => "?").join(",")})`).bind(...names).all();
  return results.filter((r) => isAdmin(env, r.username)).map((r) => r.id);
}

/** Admin routes: preview / ban / unban a person, list bans. Returns null when the path isn't ours. */
export async function banAdminRoute(req, env, path, admin, h) {
  const { json, HttpError, isAdmin, log } = h;
  const m = path.match(/^\/api\/admin\/users\/(\d+)\/ban$/);
  if (m) {
    const id = Number(m[1]);
    const target = await env.DB.prepare("SELECT id, username FROM users WHERE id = ?").bind(id).first();
    if (!target) throw new HttpError(404, "Not found", "not_found");
    if (isAdmin(env, target.username)) throw new HttpError(400, "Admins can't be banned.", "admin_protected");
    const group = await groupOf(env, id);
    const mine = await marksOf(env, group);
    const safe = await marksOf(env, await adminIds(env, isAdmin));
    const pick = (k) => [...mine[k]].filter((v) => !safe[k].has(v));
    const plan = { ip: pick("ip"), device: pick("device"), fp: pick("fp"), hw: pick("hw") };
    const skipped = ["ip", "device", "fp", "hw"].reduce((n, k) => n + mine[k].size - plan[k].length, 0);

    if (req.method === "GET") {
      const { results } = await env.DB.prepare(`SELECT username FROM users WHERE id IN (${group.map(() => "?").join(",")})`).bind(...group).all();
      const banned = !!(await env.DB.prepare(`SELECT 1 FROM bans WHERE user_id IN (${group.map(() => "?").join(",")}) LIMIT 1`).bind(...group).first());
      return json({ banned, accounts: results.map((r) => `${r.username}@${env.MAIL_DOMAIN}`), ips: plan.ip, devices: plan.device.length, computers: plan.fp.length, hardware: plan.hw.length, skipped });
    }
    if (req.method === "POST") {
      const now = Date.now();
      const rows = [...plan.ip.map((v) => ["ip", v]), ...plan.device.map((v) => ["device", v]), ...plan.fp.map((v) => ["fp", v]), ...plan.hw.map((v) => ["hw", v])];
      for (const [kind, value] of rows) {
        await env.DB.prepare("INSERT OR REPLACE INTO bans (kind, value, user_id, created_at) VALUES (?, ?, ?, ?)").bind(kind, value, id, now).run();
      }
      for (const uid of group) {
        await env.DB.prepare("INSERT INTO user_meta (user_id, suspended) VALUES (?, 1) ON CONFLICT(user_id) DO UPDATE SET suspended = 1").bind(uid).run();
        await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(uid).run();
      }
      cache.clear();
      log("admin", "🚫 חסימה מלאה (IP + מכשיר)", { "מנהל": admin.email, "משתמש": `${target.username}@${env.MAIL_DOMAIN}`, "כתובות": group.length, "IP": plan.ip.length, "דפדפנים": plan.device.length, "טביעות": plan.fp.length, "HWID": plan.hw.length });
      return json({ ok: true, ips: plan.ip.length, devices: plan.device.length, computers: plan.fp.length, hardware: plan.hw.length, accounts: group.length });
    }
    if (req.method === "DELETE") {
      const q = group.map(() => "?").join(",");
      await env.DB.prepare(`DELETE FROM bans WHERE user_id IN (${q})`).bind(...group).run();
      for (const uid of group) await env.DB.prepare("UPDATE user_meta SET suspended = 0 WHERE user_id = ?").bind(uid).run();
      cache.clear();
      log("admin", "✅ חסימה מלאה בוטלה", { "מנהל": admin.email, "משתמש": `${target.username}@${env.MAIL_DOMAIN}` });
      return json({ ok: true });
    }
  }
  const del = path.match(/^\/api\/admin\/bans\/(\d+)$/);
  if (del && req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM bans WHERE user_id = ?").bind(Number(del[1])).run();
    cache.clear();
    return json({ ok: true });
  }
  if (path === "/api/admin/bans" && req.method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT b.user_id, u.username, COUNT(*) AS n, SUM(b.kind = 'ip') AS ips, MAX(b.created_at) AS at
         FROM bans b LEFT JOIN users u ON u.id = b.user_id GROUP BY b.user_id ORDER BY at DESC LIMIT 200`,
    ).all();
    return json({ bans: results.map((r) => ({ userId: r.user_id, email: r.username ? `${r.username}@${env.MAIL_DOMAIN}` : null, items: r.n, ips: r.ips, createdAt: r.at })) });
  }
  return null;
}
