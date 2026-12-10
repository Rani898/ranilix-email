// Nightly backup of the account data (everything except mail bodies, logs and short-lived rows) into KV.
// Mail itself is covered by D1 Time Travel (restore the whole database to any minute of the last 7 days).
// Kept 14 nights; the admin panel lists them and can download one as a JSON file.
const KEEP = 14;
const SKIP = new Set(["messages", "attachments", "sessions", "rate_limits", "oauth_states", "passkey_challenges", "drive_unlocks",
  "ai_chat", "advisor_chat", "auto_reply_log", "drive_share_visits", "message_cards", "broadcast_messages", "report_images", "device_sessions"]);
// Big columns left out (pictures stored inline).
const SELECT = { profiles: "SELECT user_id, display_name, signature, updated_at FROM profiles" };

async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function runBackup(env) {
  const { results: tables } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all();
  const names = tables.map((t) => t.name).filter((n) => !SKIP.has(n) && /^[a-z_]+$/.test(n));
  // One batch = one round trip, so this fits the free plan's per-run query limit.
  const res = await env.DB.batch(names.map((n) => env.DB.prepare(SELECT[n] || `SELECT * FROM ${n}`)));
  const data = Object.fromEntries(names.map((n, i) => [n, res[i].results]));
  const rows = Object.values(data).reduce((a, r) => a + r.length, 0);
  const day = new Date().toISOString().slice(0, 10);
  const body = await gzip(JSON.stringify({ version: 1, createdAt: Date.now(), tables: data }));
  await env.FILES.put(`backup:${day}`, body, { metadata: { createdAt: Date.now(), rows, tables: names.length, bytes: body.length } });
  const { keys } = await env.FILES.list({ prefix: "backup:" });
  const old = keys.map((k) => k.name).sort().slice(0, Math.max(0, keys.length - KEEP));
  for (const k of old) await env.FILES.delete(k);
  return { day, rows, tables: names.length, bytes: body.length };
}

/** Admin: GET /api/admin/backups · POST /api/admin/backups (make one now) · GET /api/admin/backups/:day (download) */
export async function backupAdminRoute(req, env, path, admin, h) {
  const { json, HttpError, log } = h;
  if (path === "/api/admin/backups" && req.method === "GET") {
    const { keys } = await env.FILES.list({ prefix: "backup:" });
    return json({ backups: keys.map((k) => ({ day: k.name.slice(7), ...(k.metadata || {}) })).sort((a, b) => (a.day < b.day ? 1 : -1)) });
  }
  if (path === "/api/admin/backups" && req.method === "POST") {
    const r = await runBackup(env);
    log("admin", "💾 גיבוי ידני", { "מנהל": admin.email, "שורות": r.rows, "טבלאות": r.tables });
    return json(r);
  }
  const m = path.match(/^\/api\/admin\/backups\/(\d{4}-\d{2}-\d{2})$/);
  if (m && req.method === "GET") {
    const obj = await env.FILES.get(`backup:${m[1]}`, "arrayBuffer");
    if (!obj) throw new HttpError(404, "No backup for that day.", "not_found");
    log("admin", "⬇️ הורדת גיבוי", { "מנהל": admin.email, "יום": m[1] });
    return new Response(obj, { headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="ranilix-backup-${m[1]}.json.gz"` } });
  }
  return null;
}
