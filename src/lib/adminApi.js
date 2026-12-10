// Admin panel API. The server is what actually protects these routes:
// it answers "not found" to anyone who isn't listed in ADMIN_USERS.
// In demo mode (no server) everything runs on sample data kept in this browser.

import { API_URL, BRAND, DEMO_MODE } from "../config.js";
import { ApiError, request } from "./api.js";
import { getSession } from "./session.js";
import { loadMailbox, saveMailbox } from "./mailbox.js";
import * as supportDemo from "./supportDemo.js";

const MB_ = 1024 * 1024;
const kindOf = (mime = "") => (/^image\//.test(mime) ? "images" : /^video\//.test(mime) ? "videos" : /^audio\//.test(mime) ? "audio"
  : /zip|rar|7z|tar|compressed/.test(mime) ? "archives" : /pdf|^text\/|word|sheet|presentation|document/.test(mime) ? "docs" : "other");
let demoFiles = null;
function demoDriveFiles() {
  if (demoFiles) return demoFiles;
  const owners = ["maya", "avi", "noa", "tal", "yossi", "dana", "omer"];
  const names = [["vacation-2026.mp4", "video/mp4", 640], ["wedding-photos.zip", "application/zip", 310], ["CV-final.pdf", "application/pdf", 1.2], ["IMG_4821.jpg", "image/jpeg", 4.1],
    ["minecraft-server-backup.rar", "application/x-rar-compressed", 220], ["song-demo.mp3", "audio/mpeg", 7.4], ["budget.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 0.3],
    ["screen-recording.mov", "video/quicktime", 180], ["logo.png", "image/png", 0.8], ["school-project.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 2.2],
    ["fivem-resources.7z", "application/x-7z-compressed", 95], ["birthday.mp4", "video/mp4", 72], ["notes.txt", "text/plain", 0.01], ["game-clip.mp4", "video/mp4", 55], ["scan.pdf", "application/pdf", 3.3]];
  demoFiles = names.map(([name, mime, mb], i) => ({ id: i + 1, name, mime, size: Math.round(mb * MB_), createdAt: Date.now() - i * 7.3 * 3600e3, shared: i % 4 === 0, downloads: i % 4 === 0 ? (i * 7) % 40 : 0, userId: (i % owners.length) + 2, owner: `${owners[i % owners.length]}@${BRAND.domain}` }));
  return demoFiles;
}

/* ---------------- Live ---------------- */

const live = {
  stats: () => request("/api/admin/stats", { auth: true }),
  users: (q = "", offset = 0) => request(`/api/admin/users?q=${encodeURIComponent(q)}&offset=${offset}`, { auth: true }),
  setSuspended: (id, suspended) => request(`/api/admin/users/${id}/suspend`, { method: "POST", body: { suspended }, auth: true }),
  resetPassword: (id, password) => request(`/api/admin/users/${id}/password`, { method: "POST", body: { password }, auth: true }),
  setAccountLimit: (id, max) => request(`/api/admin/users/${id}/accounts`, { method: "PUT", body: { max }, auth: true }),
  setStaff: (id, support) => request(`/api/admin/users/${id}/staff`, { method: "PUT", body: { support }, auth: true }),
  setDriveQuota: (id, quotaMb) => request(`/api/admin/users/${id}/drive`, { method: "PUT", body: { quotaMb }, auth: true }),
  setTempAccess: (id, allowed) => request(`/api/admin/users/${id}/temp`, { method: "PUT", body: { allowed }, auth: true }),
  deleteUser: (id, confirm) => request(`/api/admin/users/${id}`, { method: "DELETE", body: { confirm }, auth: true }),
  signups: (hours = 48) => request(`/api/admin/signups?hours=${hours}`, { auth: true }),
  bulkDelete: (ids, confirm) => request("/api/admin/users/bulk-delete", { method: "POST", body: { ids, confirm }, auth: true }),
  broadcasts: () => request("/api/admin/broadcasts", { auth: true }),
  discord: () => request("/api/admin/discord", { auth: true }),
  discordRegister: () => request("/api/admin/discord/register", { method: "POST", auth: true }),
  discordRoles: () => request("/api/admin/discord/roles", { auth: true }),
  backups: () => request("/api/admin/backups", { auth: true }),
  backupNow: () => request("/api/admin/backups", { method: "POST", auth: true }),
  weeklyReport: () => request("/api/admin/weekly-report", { method: "POST", auth: true }),
  async backupDownload(day) {
    const res = await fetch(`${API_URL}/api/admin/backups/${day}`, { headers: { Authorization: `Bearer ${getSession()?.token || ""}` } });
    if (!res.ok) throw new ApiError("", "generic");
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: `ranilix-backup-${day}.json.gz` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  discordMembers: (q) => request(`/api/admin/discord/members?q=${encodeURIComponent(q)}`, { auth: true }),
  discordMemberRole: (memberId, roleId, give, memberName, roleName) => request("/api/admin/discord/member-role", { method: "POST", body: { memberId, roleId, give, memberName, roleName }, auth: true }),
  reports: (status = "open") => request(`/api/admin/reports?status=${status}`, { auth: true }),
  setReportStatus: (id, status) => request(`/api/admin/reports/${id}`, { method: "PUT", body: { status }, auth: true }),
  deleteReport: (id) => request(`/api/admin/reports/${id}`, { method: "DELETE", auth: true }),
  reportImages: (id) => request(`/api/admin/reports/${id}/images`, { auth: true }),
  driveStats: () => request("/api/admin/drive/stats", { auth: true }),
  driveUsers: () => request("/api/admin/drive/users", { auth: true }),
  driveFiles: ({ q = "", filter = "all", sort = "size", user = 0, offset = 0 } = {}) =>
    request(`/api/admin/drive/files?${new URLSearchParams({ q, filter, sort, user: String(user || ""), offset: String(offset) })}`, { auth: true }),
  driveFileLink: async (id) => `${API_URL}${(await request(`/api/admin/drive/files/${id}/link`, { method: "POST", auth: true })).path}`,
  driveUnshare: (id) => request(`/api/admin/drive/files/${id}/unshare`, { method: "POST", auth: true }),
  driveDelete: (id) => request(`/api/admin/drive/files/${id}`, { method: "DELETE", auth: true }),
  banPreview: (id) => request(`/api/admin/users/${id}/ban`, { auth: true }),
  ban: (id) => request(`/api/admin/users/${id}/ban`, { method: "POST", auth: true }),
  unban: (id) => request(`/api/admin/users/${id}/ban`, { method: "DELETE", auth: true }),
  support: (status = "open") => request(`/api/admin/support?status=${status}`, { auth: true }),
  supportThread: (id) => request(`/api/admin/support/${id}`, { auth: true }),
  supportReply: (id, message) => request(`/api/admin/support/${id}/messages`, { method: "POST", body: { message }, auth: true }),
  supportStatus: (id, status) => request(`/api/admin/support/${id}`, { method: "PUT", body: { status }, auth: true }),
  supportDelete: (id) => request(`/api/admin/support/${id}`, { method: "DELETE", auth: true }),
  supportOnline: (online) => request("/api/admin/support-settings", { method: "PUT", body: { online }, auth: true }),
  supportAi: (ai) => request("/api/admin/support-settings", { method: "PUT", body: { ai }, auth: true }),
  sendBroadcast: (subject, body, test) => request("/api/admin/broadcasts", { method: "POST", body: { subject, body, test }, auth: true }),
  settings: () => request("/api/admin/settings", { auth: true }),
  saveSettings: (patch) => request("/api/admin/settings", { method: "PUT", body: patch, auth: true }),
  advisor: () => request("/api/ai/advisor", { auth: true }),
  advisorSend: (text) => request("/api/ai/advisor", { method: "POST", body: { text }, auth: true }),
  advisorClear: () => request("/api/ai/advisor", { method: "DELETE", auth: true }),
  advisorSnapshot: () => request("/api/ai/advisor/snapshot", { auth: true }),
};

/* ---------------- Demo (sample data) ---------------- */

const KEY = "ranilix.demo.admin";
const DAY = 24 * 3600 * 1000;
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function seed() {
  const now = Date.now();
  const me = getSession()?.email || `rani@${BRAND.domain}`;
  const names = ["noa", "avi", "maya", "tal", "yossi", "dana", "omer", "shira", "eli", "lior", "nir", "gal"];
  const users = names.map((n, i) => ({
    id: String(i + 2),
    email: `${n}@${BRAND.domain}`,
    createdAt: now - (i * 1.3 + 0.2) * DAY,
    lastLoginAt: i % 4 === 3 ? null : now - (i * 0.7 + 0.1) * DAY,
    messages: 3 + ((i * 7) % 23),
    storageBytes: ((i * 389) % 2400) * 1024,
    suspended: n === "omer",
    admin: false,
    accounts: { used: 1 + (i % 3), max: i === 1 ? 10 : 5, tagBonus: i === 1 ? 5 : 0 },
    drive: { used: ((i * 7919) % 90) * 1024 * 1024, quota: 100 * 1024 * 1024, custom: false },
  }));
  users.push({ id: "1", email: me, createdAt: now - 20 * DAY, lastLoginAt: now, messages: 9, storageBytes: 0, suspended: false, admin: true, accounts: { used: 1, max: 5 } });
  // Demo: the first three addresses belong to the same person.
  const group = users.slice(0, 3).reverse().map((u, i) => ({ id: u.id, email: u.email, createdAt: u.createdAt, main: i === 0 }));
  for (const u of users) {
    const inGroup = group.some((g) => g.id === u.id);
    u.linked = inGroup ? group : [{ id: u.id, email: u.email, createdAt: u.createdAt, main: true }];
    u.accounts = { ...u.accounts, used: u.linked.length };
  }
  return {
    users,
    broadcasts: [{ id: "b1", subject: "Dark mode is here 🌙", body: "Hi!\n\nRanilix now has dark mode.", createdAt: now - 3 * DAY, sentBy: "rani", recipients: 12, read: 8 }],
    settings: { signupsOpen: true, outboundEnabled: true, outboundConfigured: false, announcement: { enabled: false, text: "", level: "info" } },
  };
}
function demoReports() {
  const s = load();
  if (!s.reports) {
    const now = Date.now();
    s.reports = [
      { id: "r1", email: `noa@${BRAND.domain}`, category: "bug", message: "I didn't get the code from Discord. I waited 10 minutes.", page: "/inbox", userAgent: "Chrome on Android", createdAt: now - 2 * 3600 * 1000, status: "open" },
      { id: "r2", email: `avi@${BRAND.domain}`, category: "idea", message: "It would be great to have folders for school and work.", page: "/inbox", userAgent: "Safari on iPhone", createdAt: now - 26 * 3600 * 1000, status: "open" },
      { id: "r3", email: `maya@${BRAND.domain}`, category: "spam", message: "I keep getting ads from the same address.", page: "/inbox", userAgent: "Edge on Windows", createdAt: now - 4 * DAY, status: "resolved" },
    ];
    save(s);
  }
  return s.reports;
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.users) return s; } catch { /* ignore */ }
  const s = seed(); save(s); return s;
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }

const demo = {
  async stats() {
    await delay(250);
    const s = load();
    const now = Date.now();
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const from = start.getTime() - 13 * DAY;
    const sample = [2, 1, 3, 0, 4, 2, 5, 3, 2, 6, 4, 3, 7, 5];
    return {
      users: s.users.length,
      recipients: s.users.filter((u) => !u.suspended).length,
      newToday: s.users.filter((u) => u.createdAt > now - DAY).length,
      newWeek: s.users.filter((u) => u.createdAt > now - 7 * DAY).length,
      activeWeek: s.users.filter((u) => (u.lastActiveAt || u.lastLoginAt) > now - 7 * DAY).length,
      messages: s.users.reduce((n, u) => n + u.messages, 0),
      receivedToday: 14,
      storageBytes: s.users.reduce((n, u) => n + u.storageBytes, 0),
      files: 23,
      broadcasts: s.broadcasts.length,
      signups: sample.map((count, i) => ({ day: from + i * DAY, count })),
      signupsOpen: s.settings.signupsOpen,
      openReports: demoReports().filter((r) => r.status === "open").length,
      driveUsed: s.users.reduce((n, u) => n + (u.drive?.used || 0), 0), driveCapacity: 1024 * 1024 * 1024, driveBackend: "kv",
    };
  },
  async users(q = "") {
    await delay(200);
    const list = load().users.filter((u) => u.email.includes(q.toLowerCase())).sort((a, b) => b.createdAt - a.createdAt);
    return { total: list.length, users: list };
  },
  async setSuspended(id, suspended) {
    const s = load();
    const u = s.users.find((x) => x.id === id);
    if (u?.admin) throw new ApiError("", "admin_protected");
    if (u) u.suspended = suspended;
    save(s);
  },
  async resetPassword() { await delay(300); },
  async setAccountLimit(id, max) {
    await delay(250);
    const n = Math.floor(Number(max));
    if (!(n >= 1 && n <= 100)) throw new ApiError("", "accounts_range");
    const s = load();
    const u = s.users.find((x) => x.id === id);
    if (u) u.accounts = { used: u.accounts?.used || 1, max: n };
    save(s);
    return { ok: true, accounts: u?.accounts };
  },
  async deleteUser(id, confirm) {
    const s = load();
    const u = s.users.find((x) => x.id === id);
    if (u?.admin) throw new ApiError("", "admin_protected");
    if (!u || confirm.toLowerCase() !== u.email.split("@")[0]) throw new ApiError("", "confirm_mismatch");
    s.users = s.users.filter((x) => x.id !== id);
    save(s);
  },
  async signups(hours = 48) {
    await delay(200);
    const now = Date.now();
    const mk = (i, name, net, country, dev, vpn) => ({ id: 9000 + i, username: name, email: `${name}@${BRAND.domain}`, createdAt: now - i * 7 * 60000, ip: vpn ? `185.${100 + i}.12.${i}` : "79.180.4.22", country, network: net, device: dev, userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/131", vpn, sent: 0, lastSeen: now - i * 6 * 60000, ownerId: null, admin: false });
    const fake = Array.from({ length: 8 }, (_, i) => mk(i + 1, `user${4810 + i}`, i % 2 ? "M247 Europe SRL" : "Datacamp Limited", ["AT", "AE", "ES", "SG"][i % 4], "a1b2c3d4e5f60718", true));
    return { hours, users: [...fake, mk(20, "dana.levi", "Bezeq International", "IL", "ffee001122334455", false)].filter((u) => u.createdAt > now - hours * 3600000) };
  },
  async bulkDelete(ids, confirm) { await delay(300); if (confirm !== `delete ${ids.length}`) throw new ApiError("", "confirm_mismatch"); return { ok: true, deleted: ids.length }; },
  async broadcasts() { await delay(150); return { broadcasts: load().broadcasts }; },
  async discord() { await delay(150); return { appId: "", hasPublicKey: false, hasToken: false, linked: false, channels: {}, inviteUrl: "" }; },
  async discordRegister() { await delay(300); throw new ApiError("", "discord_no_token"); },
  async backups() { await delay(200); const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); return { backups: [0, 1, 2].map((n) => ({ day: d(n), createdAt: Date.now() - n * 864e5, rows: 4210 - n * 30, tables: 44, bytes: 812000 - n * 5000 })) }; },
  async backupNow() { await delay(700); return { day: new Date().toISOString().slice(0, 10), rows: 4215, tables: 44, bytes: 813000 }; },
  async backupDownload() { await delay(300); },
  async weeklyReport() { await delay(500); return { signups: [42, 30] }; },
  async discordRoles() { await delay(200); return { roles: [
    { id: "1", name: "בעלים", color: 0xef4444, admin: true, managed: false, assignable: false },
    { id: "5", name: "Ranilix Bot", color: 0, admin: true, managed: true, assignable: false },
    { id: "2", name: "מנהל", color: 0xf59e0b, admin: true, managed: false, assignable: true },
    { id: "3", name: "צוות", color: 0x3b82f6, admin: false, managed: false, assignable: true },
    { id: "4", name: "📧 משתמש Ranilix", color: 0x22c55e, admin: false, managed: false, assignable: true },
  ] }; },
  async discordMembers(q) { await delay(250); return { members: String(q).length < 2 ? [] : [{ id: "123456789012345678", username: "rani_new", name: "Rani", roles: ["4"], avatar: null }] }; },
  async discordMemberRole() { await delay(250); return { ok: true }; },
  async reports(status = "open") {
    await delay(150);
    const all = demoReports();
    const list = status === "all" ? all : all.filter((r) => r.status === status);
    return { open: all.filter((r) => r.status === "open").length, resolved: all.filter((r) => r.status === "resolved").length, reports: list };
  },
  async setReportStatus(id, status) { const s = load(); s.reports = demoReports().map((r) => (r.id === id ? { ...r, status } : r)); save(s); },
  support: (status) => supportDemo.adminList(status),
  supportThread: (id) => supportDemo.adminGet(id),
  supportReply: (id, message) => supportDemo.adminReply(id, message, (getSession()?.email || "admin").split("@")[0]),
  supportStatus: (id, status) => supportDemo.adminSetStatus(id, status),
  supportDelete: (id) => supportDemo.adminDelete(id),
  supportOnline: (online) => supportDemo.adminSetOnline(online),
  supportAi: async (ai) => ({ ai, aiReady: false }),
  async reportImages() { return { images: [] }; },
  async driveStats() {
    await delay(200);
    const f = demoDriveFiles();
    const sum = (a) => a.reduce((n, x) => n + x.size, 0);
    const kinds = {};
    for (const x of f) { const k = kindOf(x.mime); kinds[k] = { n: (kinds[k]?.n || 0) + 1, bytes: (kinds[k]?.bytes || 0) + x.size }; }
    return { backend: "r2", capacity: 500 * 1024 ** 3, maxFile: 5 * 1024 ** 3, defaultMb: 100, used: sum(f), files: f.length, folders: 9, owners: new Set(f.map((x) => x.owner)).size,
      shared: f.filter((x) => x.shared).length, downloads: f.reduce((n, x) => n + x.downloads, 0), uploadsInProgress: 1, today: { files: 3, bytes: 41 * MB_ }, kinds };
  },
  async driveUsers() {
    await delay(150);
    const by = {};
    for (const x of demoDriveFiles()) { const u = (by[x.owner] ||= { id: x.userId, email: x.owner, used: 0, files: 0, shared: 0, last: 0, quota: 100 * MB_ }); u.used += x.size; u.files++; u.shared += x.shared ? 1 : 0; u.last = Math.max(u.last, x.createdAt); }
    return { users: Object.values(by).sort((a, b) => b.used - a.used) };
  },
  async driveFiles({ q = "", filter = "all", sort = "size", user = 0 } = {}) {
    await delay(150);
    let f = demoDriveFiles();
    if (q) f = f.filter((x) => (x.name + x.owner).toLowerCase().includes(q.toLowerCase()));
    if (user) f = f.filter((x) => x.userId === user);
    if (filter === "shared") f = f.filter((x) => x.shared);
    else if (filter === "big") f = f.filter((x) => x.size >= 50 * MB_);
    else if (filter !== "all") f = f.filter((x) => kindOf(x.mime) === filter);
    f.sort(sort === "new" ? (a, b) => b.createdAt - a.createdAt : (a, b) => b.size - a.size);
    return { total: f.length, files: f.slice(0, 50) };
  },
  async driveFileLink() { return "#"; },
  async driveUnshare(id) { const s = demoDriveFiles(); const x = s.find((y) => y.id === id); if (x) x.shared = false; return { ok: true }; },
  async driveDelete(id) { const s = demoDriveFiles(); const i = s.findIndex((y) => y.id === id); if (i >= 0) s.splice(i, 1); return { ok: true }; },
  async banPreview(id) {
    await delay(200);
    const u = load().users.find((x) => x.id === id);
    return { banned: !!u?.banned, accounts: [u?.email].filter(Boolean), ips: ["85.130.12.44", "2a0d:6fc0:1a2b:3c4d::/64"], devices: 1, computers: 2, hardware: 1, skipped: 0 };
  },
  async ban(id) {
    const s = load(); const u = s.users.find((x) => x.id === id);
    if (u?.admin) throw new ApiError("", "admin_protected");
    if (u) { u.banned = true; u.suspended = true; }
    save(s);
    return { ok: true, ips: 2, devices: 1, computers: 2, accounts: 1 };
  },
  async unban(id) {
    const s = load(); const u = s.users.find((x) => x.id === id);
    if (u) { u.banned = false; u.suspended = false; }
    save(s);
    return { ok: true };
  },
  async deleteReport(id) { const s = load(); s.reports = demoReports().filter((r) => r.id !== id); save(s); },
  async sendBroadcast(subject, body, test) {
    await delay(500);
    if (!subject.trim() || !body.trim()) throw new ApiError("", "broadcast_empty");
    const email = getSession()?.email;
    // In demo mode the update lands in your own inbox so you can see it.
    const box = loadMailbox(email);
    saveMailbox(email, [{
      id: `bc${Date.now()}`, folder: "inbox", from: { name: "Ranilix Team", email: `team@${BRAND.domain}` }, to: email,
      subject: test ? `[Test] ${subject}` : subject, body, date: Date.now(), read: false, starred: false, attachments: [],
    }, ...box]);
    const s = load();
    const recipients = test ? 1 : s.users.filter((u) => !u.suspended).length;
    if (!test) {
      s.broadcasts.unshift({ id: `b${Date.now()}`, subject, body, createdAt: Date.now(), sentBy: email.split("@")[0], recipients, read: 0 });
      save(s);
    }
    return { ok: true, recipients, test: !!test };
  },
  async settings() { await delay(150); return { tempMode: "chosen", vpnBlock: "signup", driveDefaultMb: 100, drive: { backend: "kv", capacityMb: 1024, maxFileMb: 24 }, ...load().settings }; },
  async setStaff(id, support) { const s = load(); const u = s.users.find((x) => x.id === id); if (u) u.staff = !!support; save(s); return { ok: true, staff: !!support }; },
  async setDriveQuota(id, quotaMb) {
    if (quotaMb !== null && !(quotaMb >= 0 && quotaMb <= 1024)) throw new ApiError("", "drive_quota_range", { max: 1024 });
    const s = load(); const u = s.users.find((x) => x.id === id);
    if (u) u.drive = { used: u.drive?.used || 0, quota: (quotaMb ?? 100) * 1024 * 1024, custom: quotaMb !== null };
    save(s); return { ok: true };
  },
  async setTempAccess(id, allowed) { const s = load(); const u = s.users.find((x) => x.id === id); if (u) u.tempAccess = !!allowed; save(s); return { ok: true, tempAccess: !!allowed }; },
  async saveSettings(patch) {
    const s = load();
    if (typeof patch.signupsOpen === "boolean") s.settings.signupsOpen = patch.signupsOpen;
    if (typeof patch.outboundEnabled === "boolean") s.settings.outboundEnabled = patch.outboundEnabled;
    if (patch.announcement) s.settings.announcement = { ...s.settings.announcement, ...patch.announcement };
    if (["off", "chosen", "all"].includes(patch.tempMode)) s.settings.tempMode = patch.tempMode;
    if (["off", "signup", "all"].includes(patch.vpnBlock)) s.settings.vpnBlock = patch.vpnBlock;
    if (patch.driveDefaultMb !== undefined) s.settings.driveDefaultMb = Number(patch.driveDefaultMb);
    save(s);
    return { tempMode: "chosen", ...s.settings };
  },
};

/* Advisor room (demo): kept in this browser, with a canned answer. */
const ADV = "ranilix.demo.advisor";
const advLoad = () => { try { return JSON.parse(localStorage.getItem(ADV)) || []; } catch { return []; } };
const advSave = (m) => { try { localStorage.setItem(ADV, JSON.stringify(m)); } catch { /* ignore */ } };
Object.assign(demo, {
  advisor: async () => ({ ready: true, messages: advLoad() }),
  advisorClear: async () => { advSave([]); return { ok: true }; },
  advisorSnapshot: async () => ({ snapshot: "Registered users: 13\nNew sign-ups: last 7 days 6\nActive users: last 7 days 9 = 69% of all" }),
  async advisorSend(text) {
    await new Promise((r) => setTimeout(r, 900));
    const m = advLoad(), now = Date.now();
    m.push({ id: String(now), role: "user", text, at: now });
    const reply = { id: String(now + 1), role: "model", at: now + 1, text: "(תצוגה) באתר האמיתי היועץ עונה בעזרת Workers AI ורואה את המספרים החיים של האתר.\n\n1. **מה חלש:** …\n2. **מה לעשות השבוע:** …" };
    m.push(reply); advSave(m);
    return { message: reply };
  },
});

export const adminApi = DEMO_MODE ? demo : live;
