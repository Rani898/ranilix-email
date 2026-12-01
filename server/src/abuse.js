// Sign-up abuse protection: one person creating many accounts by hopping between VPN servers.
// Limits (on top of the existing 5 per IP per hour):
//  • per browser (a random id kept in the browser): 3 new accounts per day
//  • from VPN / hosting networks (all of them together): 3 per hour, 10 per day
//  • whole site: 40 per hour, as a safety brake
// Plus admin tools: list recent sign-ups with where they came from, and delete many at once.
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

// Organizations behind most VPN exits and cloud servers. Home and mobile ISPs don't match.
// Cloudflare, Akamai and Fastly are left out on purpose: iPhone users with iCloud Private Relay come through them.
const HOSTING_RE = /m247|datacamp|cdn77|hetzner|\bovh|digitalocean|amazon|aws|google cloud|google llc|microsoft|azure|linode|vultr|choopa|constant company|leaseweb|contabo|hostinger|tzulo|g-core|gcore|packethub|clouvider|zenlayer|psychz|quadranet|colocrossing|stark industries|ipxo|oracle|alibaba|tencent|scaleway|frantech|buyvm|proton|nord|surfshark|mullvad|private internet|kape|cyberghost|windscribe|expressvpn|hide\.me|ipvanish|hosting|datacenter|data center|dedicated server|vps|cloud computing|cloud services|cloud hosting|cloud llc|cloud limited/i;

export const isHostingNetwork = (network) => !!network && HOSTING_RE.test(network);
const cleanDevice = (d) => (typeof d === "string" && /^[a-z0-9]{16,64}$/i.test(d) ? d.toLowerCase() : "");

/** Throws 429 (rate_limited) when a sign-up looks like mass creation. Returns facts to store after sign-up. */
export async function signupGuard(env, req, { rateLimit, log, country, deviceId, joiningGroup }) {
  const network = String(req.cf?.asOrganization || "").slice(0, 80);
  const device = cleanDevice(deviceId);
  const hosting = isHostingNetwork(network);
  const stop = (why) => (e) => { log("security", "🛑 נחסמה הרשמה חשודה", { "סיבה": why, "מדינה": country, "רשת": network || "?" }); throw e; };
  // Someone already signed in who adds another address of their own is limited by the per-person address cap instead.
  if (device && !joiningGroup) await rateLimit(env, `signupdev:${device}`, 3, DAY).catch(stop("יותר מ-3 חשבונות מאותו דפדפן היום"));
  if (hosting) {
    await rateLimit(env, "signup:vpn:h", 3, HOUR).catch(stop("הרבה הרשמות דרך VPN/שרתים בשעה האחרונה"));
    await rateLimit(env, "signup:vpn:d", 10, DAY).catch(stop("הרבה הרשמות דרך VPN/שרתים היום"));
  }
  await rateLimit(env, "signup:all", 40, HOUR).catch(stop("יותר מ-40 הרשמות באתר בשעה האחרונה"));
  return { network, device, hosting };
}

export async function recordSignup(env, userId, { ip, country, network, device, hosting, userAgent }) {
  await env.DB.prepare("INSERT OR REPLACE INTO signup_meta (user_id, ip, country, network, device_id, user_agent, flagged, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(userId, ip || "", country || "", network || "", device || "", String(userAgent || "").slice(0, 300), hosting ? "vpn" : "", Date.now()).run();
}

/** Admin: recent sign-ups with where they came from, and mass delete. */
export async function abuseAdminRoute(req, env, path, url, admin, h) {
  const { json, HttpError, isAdmin, deleteUserCompletely, log } = h;
  if (path === "/api/admin/signups" && req.method === "GET") {
    const hours = Math.min(Math.max(Number(url.searchParams.get("hours")) || 48, 1), 24 * 14);
    const since = Date.now() - hours * HOUR;
    const { results } = await env.DB.prepare(
      `SELECT u.id, u.username, u.created_at,
              m.ip AS m_ip, m.country AS m_country, m.network AS m_network, m.device_id, m.user_agent AS m_ua, m.flagged,
              d.ip AS d_ip, d.country AS d_country, d.network AS d_network, d.user_agent AS d_ua,
              (SELECT COUNT(*) FROM messages x WHERE x.user_id = u.id AND x.folder = 'sent') AS sent,
              (SELECT MAX(last_seen) FROM device_sessions s WHERE s.user_id = u.id) AS last_seen,
              (SELECT owner_id FROM account_owners o WHERE o.user_id = u.id) AS owner_id
         FROM users u
         LEFT JOIN signup_meta m ON m.user_id = u.id
         LEFT JOIN device_sessions d ON d.token_hash = (SELECT token_hash FROM device_sessions WHERE user_id = u.id ORDER BY created_at LIMIT 1)
        WHERE u.created_at > ? ORDER BY u.created_at DESC LIMIT 500`,
    ).bind(since).all();
    const users = results.map((r) => {
      const network = r.m_network || r.d_network || "";
      return {
        id: r.id, username: r.username, email: `${r.username}@${env.MAIL_DOMAIN}`, createdAt: r.created_at,
        ip: r.m_ip || r.d_ip || "", country: r.m_country || r.d_country || "", network,
        device: r.device_id || "", userAgent: r.m_ua || r.d_ua || "",
        vpn: r.flagged === "vpn" || isHostingNetwork(network), sent: r.sent || 0, lastSeen: r.last_seen || null,
        ownerId: r.owner_id || null, admin: isAdmin(env, r.username),
      };
    });
    return json({ hours, users });
  }
  if (path === "/api/admin/users/bulk-delete" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
    if (!ids.length) throw new HttpError(400, "Pick at least one account.", "bulk_empty");
    if (String(body.confirm || "").trim().toLowerCase() !== `delete ${ids.length}`) throw new HttpError(400, "Type the confirmation text.", "confirm_mismatch");
    const deleted = [];
    for (const id of ids) {
      const row = await env.DB.prepare("SELECT username FROM users WHERE id = ?").bind(id).first();
      if (!row || isAdmin(env, row.username)) continue;
      await deleteUserCompletely(env, id);
      deleted.push(`${row.username}@${env.MAIL_DOMAIN}`);
    }
    log("admin", "🗑️ מנהל מחק כמה משתמשים", { "מנהל": admin.email, "כמות": deleted.length, "כתובות": deleted.slice(0, 20).join(", ") + (deleted.length > 20 ? " …" : "") });
    return json({ ok: true, deleted: deleted.length });
  }
  return null;
}
