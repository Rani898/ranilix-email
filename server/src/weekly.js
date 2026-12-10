// Weekly report to Discord (Sundays, from the daily cron): this week vs. last week. Numbers only, no user data.
import { createLogger } from "./discord.js";

const DAY = 24 * 3600 * 1000;
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const delta = (a, b) => {
  if (!b) return a ? " (חדש)" : "";
  const p = Math.round(((a - b) / b) * 100);
  return ` (${p > 0 ? "▲ +" : p < 0 ? "▼ " : "= "}${p}%)`;
};
const mb = (b) => `${(Number(b || 0) / 1024 / 1024).toFixed(0)} MB`;

export async function weeklyStats(env, now = Date.now()) {
  const w1 = now - 7 * DAY, w2 = now - 14 * DAY;
  const two = (sql) => [env.DB.prepare(sql).bind(w1, now), env.DB.prepare(sql).bind(w2, w1)];
  const q = [
    ...two("SELECT COUNT(*) n FROM users WHERE created_at >= ? AND created_at < ?"),
    ...two("SELECT COUNT(DISTINCT user_id) n FROM device_sessions WHERE last_seen >= ? AND last_seen < ?"),
    ...two("SELECT COUNT(*) n FROM messages WHERE folder = 'sent' AND date >= ? AND date < ?"),
    ...two("SELECT COUNT(*) n FROM messages WHERE folder != 'sent' AND date >= ? AND date < ?"),
    ...two("SELECT COUNT(*) n FROM drive_files WHERE is_folder = 0 AND created_at >= ? AND created_at < ?"),
    ...two("SELECT COUNT(*) n FROM referrals WHERE created_at >= ? AND created_at < ?"),
    ...two("SELECT COUNT(*) n FROM reports WHERE created_at >= ? AND created_at < ?"),
    env.DB.prepare("SELECT COUNT(*) n FROM users"),
    env.DB.prepare("SELECT COALESCE(SUM(size),0) n FROM drive_files WHERE is_folder = 0"),
    env.DB.prepare("SELECT country, COUNT(*) n FROM signup_meta WHERE created_at >= ? AND country IS NOT NULL AND country != '' GROUP BY country ORDER BY n DESC LIMIT 5").bind(w1),
    env.DB.prepare("SELECT COUNT(*) n FROM signup_meta WHERE created_at >= ? AND flagged IS NOT NULL AND flagged != ''").bind(w1),
  ];
  const r = await env.DB.batch(q);
  const n = (i) => r[i].results[0]?.n || 0;
  return {
    signups: [n(0), n(1)], active: [n(2), n(3)], sent: [n(4), n(5)], received: [n(6), n(7)],
    uploads: [n(8), n(9)], invites: [n(10), n(11)], reports: [n(12), n(13)],
    totalUsers: n(14), driveBytes: n(15), countries: r[16].results, flagged: n(17),
  };
}

export async function weeklyReport(env, now = Date.now()) {
  const s = await weeklyStats(env, now);
  const line = ([a, b]) => `**${fmt(a)}**${delta(a, b)}`;
  const log = createLogger(env);
  await log("weekly", "📈 דוח שבועי — Ranilix", {
    "🆕 נרשמו": line(s.signups),
    "👥 משתמשים פעילים": line(s.active),
    "📤 מיילים נשלחו": line(s.sent),
    "📥 מיילים התקבלו": line(s.received),
    "☁️ קבצים הועלו לדרייב": line(s.uploads),
    "🤝 הצטרפו מהזמנה": line(s.invites),
    "🚩 דיווחים": line(s.reports),
    "🛡️ הרשמות חשודות": fmt(s.flagged),
    "📊 סה״כ משתמשים": fmt(s.totalUsers),
    "💾 נפח דרייב": mb(s.driveBytes),
    "🌍 מדינות מובילות": s.countries.map((c) => `${c.country} ${c.n}`).join(" · ") || "—",
  }, "השבוע האחרון מול השבוע שלפניו.");
  return s;
}
