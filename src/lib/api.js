// All calls the site makes to the Ranilix server.
// With VITE_API_URL set, these talk to the real Cloudflare Worker.
// Without it (demo mode), they use a fake in-browser backend so the site still works.

import { API_URL, BRAND, DEMO_MODE } from "../config.js";
import { getAccounts, getSession } from "./session.js";
import { loadMailbox, saveMailbox } from "./mailbox.js";
import { formatBytes } from "./validation.js";
import * as supportDemo from "./supportDemo.js";

/** Error with a translation code (see errors.* in the i18n files). */
export class ApiError extends Error {
  constructor(message, code, params) {
    super(message);
    this.code = code;
    this.params = params;
  }
}
export class AuthError extends ApiError {}

// Attachment limits. Demo mode keeps files in browser storage, so it allows much less.
export const LIMITS = DEMO_MODE
  ? { maxFiles: 5, maxFile: 1024 * 1024, maxTotal: 3 * 1024 * 1024 }
  : { maxFiles: 10, maxFile: 10 * 1024 * 1024, maxTotal: 20 * 1024 * 1024 };

/** Returns an ApiError if the files break the limits, else null. */
export function checkFiles(files) {
  if (files.length > LIMITS.maxFiles) return new ApiError("", "too_many_files", { max: LIMITS.maxFiles });
  const big = files.find((f) => f.size > LIMITS.maxFile);
  if (big) return new ApiError("", "file_too_big", { name: big.name, max: formatBytes(LIMITS.maxFile) });
  if (files.reduce((s, f) => s + f.size, 0) > LIMITS.maxTotal) return new ApiError("", "total_too_big", { max: formatBytes(LIMITS.maxTotal) });
  return null;
}

// "<browser id>.<browser fingerprint>.<hardware id>" sent with every request, so a full ban can't be dodged by a new account.
let clientIdP = null;
const clientId = () => (clientIdP ||= Promise.all([fingerprint(), hardwareId()]).then(([fp, hw]) => [deviceId() || "", fp || "", hw || ""].join(".").replace(/\.+$/, "")).catch(() => ""));

export async function request(path, { method = "GET", body, form, auth = false, raw = false, headers: extra = {} } = {}) {
  const headers = { ...extra };
  const cid = await clientId();
  if (cid) headers["X-Rx-Id"] = cid;
  if (body) headers["Content-Type"] = "application/json";
  if (auth) headers.Authorization = `Bearer ${getSession()?.token || ""}`;
  if (auth && path.startsWith("/api/drive")) { const u = unlockHeader(); if (u) headers["X-Drive-Unlock"] = u; }
  let res;
  try {
    res = await fetch(API_URL + path, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError("Can't reach the server.", "network");
  }
  if (raw && res.ok) return res;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && auth) throw new AuthError(data.error || "Please log in again.", "session");
  if (!res.ok) throw new ApiError(data.error || "Something went wrong.", data.code || "generic", data.params);
  return data;
}

/* ---------------- Demo backend ---------------- */

const RESERVED = new Set(["admin", "support", "help", "info", "root", "postmaster", "abuse", "noreply", "security", "ranilix", "team", "tips"]);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const demoEmail = () => getSession()?.email;
const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});

const demo = {
  async checkUsernameAvailable(u) { await delay(300); return !RESERVED.has(u); },
  async signUp({ username }) {
    await delay(700);
    if (getAccounts().length >= 5) throw new ApiError("limit", "account_limit", { max: 5 });
    if (RESERVED.has(username)) throw new ApiError("taken", "name_taken");
    return { email: `${username}@${BRAND.domain}`, token: null };
  },
  async logIn({ email }) { await delay(600); return { email, token: null }; },
  async logOut() {},
  async listMessages() { await delay(150); return loadMailbox(demoEmail()); },
  async updateMessage(id, patch) {
    const email = demoEmail();
    saveMailbox(email, loadMailbox(email).map((m) => (m.id === id ? { ...m, ...patch } : m)));
  },
  async deleteMessage(id) {
    const email = demoEmail();
    saveMailbox(email, loadMailbox(email).filter((m) => m.id !== id));
  },
  async sendMessage({ to, subject, body, files = [], forwardAttachments = [] }) {
    const err = checkFiles(files);
    if (err) throw err;
    await delay(400);
    const email = demoEmail();
    const box = loadMailbox(email);
    const uploaded = await Promise.all(files.map(async (f, i) => ({
      id: `a${Date.now()}${i}`, filename: f.name, mime: f.type || "application/octet-stream", size: f.size, dataUrl: await readAsDataUrl(f),
    })));
    const fwd = forwardAttachments
      .map((id) => box.flatMap((m) => m.attachments || []).find((a) => a.id === id))
      .filter(Boolean)
      .map((a, i) => ({ ...a, id: `f${Date.now()}${i}` }));
    const attachments = [...uploaded, ...fwd];
    const msg = { id: `m${Date.now()}`, folder: "sent", from: { name: email.split("@")[0], email }, to, subject, body, date: Date.now(), read: true, starred: false, attachments };
    const self = to.split(", ").includes(email) ? [{ ...msg, id: msg.id + "i", folder: "inbox", read: false }] : [];
    try {
      saveMailbox(email, [msg, ...self, ...box], true);
    } catch {
      throw new ApiError("full", "total_too_big", { max: formatBytes(LIMITS.maxTotal) });
    }
  },
  async downloadAttachment(att) {
    const res = await fetch(att.dataUrl);
    return res.blob();
  },
};

/* ---------------- Real backend ---------------- */

const live = {
  async checkUsernameAvailable(u) {
    const { available } = await request(`/api/username-available?u=${encodeURIComponent(u)}`);
    return available;
  },
  // accountTokens: addresses already signed in on this browser, so the new one joins the same person (max 5 by default).
  signUp: async ({ username, password }) => request("/api/signup", {
    method: "POST",
    body: { username, password, lang: document.documentElement.lang || "en", accountTokens: getAccounts().map((a) => a.token).filter(Boolean), ref: readRef(), deviceId: deviceId(), fingerprint: await fingerprint(), timeZone: browserTimeZone() },
  }),
  logIn: ({ email, password, remember }) => request("/api/login", { method: "POST", body: { email, password, remember } }),
  async logOut() { try { await request("/api/logout", { method: "POST", auth: true }); } catch { /* ignore */ } },
  async listMessages() { return (await request("/api/messages", { auth: true })).messages; },
  updateMessage: (id, patch) => request(`/api/messages/${id}`, { method: "PATCH", body: patch, auth: true }),
  deleteMessage: (id) => request(`/api/messages/${id}`, { method: "DELETE", auth: true }),
  async sendMessage({ to, subject, body, files = [], forwardAttachments = [] }) {
    const err = checkFiles(files);
    if (err) throw err;
    const form = new FormData();
    form.set("to", to);
    form.set("subject", subject);
    form.set("body", body);
    for (const id of forwardAttachments) form.append("forward", id);
    for (const f of files) form.append("files", f, f.name);
    return request("/api/send", { method: "POST", form, auth: true });
  },
  async downloadAttachment(att) {
    const res = await request(`/api/attachments/${att.id}`, { auth: true, raw: true });
    return res.blob();
  },
};

// Account info + site announcement
const demoSkin = () => demoRead("skin", { skin: "default", nickname: "", background: null });
demo.getSkin = async () => demoSkin();
demo.receipts = async (month) => {
  const now = new Date();
  const key = month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [y, m] = key.split("-").map(Number);
  const day = (d) => new Date(y, m - 1, d, 12).getTime();
  const all = demoRead("receipts", null) || [
    { id: "1", source: "gmail", store: "Wolt", what: "הקבלה שלך מ-Wolt", category: "food", amount: 86.9, currency: "ILS", d: 25, files: 1 },
    { id: "2", source: "ranilix", store: "שופרסל", what: "חשבונית מס/קבלה", category: "food", amount: 412.3, currency: "ILS", d: 23, files: 1 },
    { id: "3", source: "gmail", store: "AliExpress", what: "Order confirmation", category: "shop", amount: 17.3, currency: "USD", d: 21, files: 0 },
    { id: "4", source: "ranilix", store: "Spotify", what: "Your receipt", category: "subs", amount: 21.9, currency: "ILS", d: 18, files: 0 },
    { id: "5", source: "ranilix", store: "חברת החשמל", what: "קבלה על תשלום", category: "home", amount: 318, currency: "ILS", d: 12, files: 1 },
    { id: "6", source: "gmail", store: "רב-קו", what: "אישור טעינה", category: "ride", amount: 225, currency: "ILS", d: 9, files: 0 },
  ];
  const receipts = all.map((r) => ({ hidden: false, messageId: null, gmailId: null, ...r, date: day(r.d) }));
  const shown = receipts.filter((r) => !r.hidden);
  const totals = {}; const byCat = {};
  for (const r of shown) { totals[r.currency] = (totals[r.currency] || 0) + r.amount; if (r.currency === "ILS") byCat[r.category] = (byCat[r.category] || 0) + r.amount; }
  return { month: key, receipts, totals, byCategory: Object.entries(byCat).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount), count: shown.length, prevTotal: 980, summaryOn: demoRead("rsum", true), lastScan: Date.now(), gmail: "demo@gmail.com" };
};
demo.receiptsScan = async () => { await delay(600); return { ranilix: 0, gmail: 0, gmailConnected: true }; };
demo.receiptsSettings = async (summary) => { demoWrite("rsum", !!summary); return { summaryOn: !!summary }; };
demo.receiptsSendSummary = async () => ({ ok: true });
demo.receiptUpdate = async () => ({ ok: true });
demo.events = async (from, to) => ({ events: demoRead("events", []).filter((e) => e.end >= from && e.start < to) });
demo.eventCreate = async (body) => { const list = demoRead("events", []); const e = { id: String(Date.now()), color: "blue", location: "", notes: "", source: "manual", ...body, end: body.end || body.start }; demoWrite("events", [...list, e]); return e; };
demo.eventUpdate = async (id, body) => { const list = demoRead("events", []).map((e) => (e.id === id ? { ...e, ...body } : e)); demoWrite("events", list); return list.find((e) => e.id === id); };
demo.eventDelete = async (id) => { demoWrite("events", demoRead("events", []).filter((e) => e.id !== id)); return { ok: true }; };
demo.aiChat = async () => ({ ready: true, messages: demoRead("ai", []) });
demo.aiSend = async (text) => {
  await delay(700);
  const list = demoRead("ai", []);
  const now = Date.now();
  const message = { id: String(now + 1), role: "model", text: "💗 (בתצוגה הזו מוצ'י רק מתאמן. באתר האמיתי הוא עונה בעזרת Workers AI של Cloudflare.)", at: now };
  demoWrite("ai", [...list, { id: String(now), role: "user", text, at: now }, message]);
  return { message };
};
demo.aiClear = async () => { demoWrite("ai", []); return { ok: true }; };
demo.saveSkin = async (body) => { const s = { ...demoSkin(), ...body }; demoWrite("skin", s); return s; };
demo.uploadSkinBackground = async (file) => {
  const background = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const s = { ...demoSkin(), background }; demoWrite("skin", s); return s;
};
demo.removeSkinBackground = async () => { const s = { ...demoSkin(), background: null }; demoWrite("skin", s); return s; };
demo.uploadSkinSticker = async (file) => {
  const sticker = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const s = { ...demoSkin(), sticker }; demoWrite("skin", s); return s;
};
demo.removeSkinSticker = async () => { const s = { ...demoSkin(), sticker: null }; demoWrite("skin", s); return s; };
demo.getMe = async () => {
  const email = demoEmail();
  const ar = await demo.getAutoReply();
  const now = Date.now();
  return {
    email, isAdmin: email?.split("@")[0] === "rani", isStaff: false, accounts: { used: getAccounts().length, max: 5 }, profile: await demo.getProfile(),
    tempAllowed: true, autoReplyOn: !!(ar.enabled && ar.body && (!ar.startsAt || ar.startsAt <= now) && (!ar.endsAt || ar.endsAt > now)),
    skin: demoSkin(),
    discord: { linked: false, name: "", wearing: false, bonus: 0, perTag: 5, graceHours: 12, oauth: false, invite: "https://discord.gg/EfgYMfQBp" },
  };
};
demo.getAnnouncement = async () => {
  try {
    const a = JSON.parse(localStorage.getItem("ranilix.demo.admin") || "{}").settings?.announcement;
    return a?.enabled && a.text ? a : { enabled: false };
  } catch { return { enabled: false }; }
};
live.getMe = () => request("/api/me", { auth: true });
live.discordConnect = () => request("/api/discord/connect", { method: "POST", auth: true });
demo.discordConnect = async () => { throw new ApiError("off", "discord_oauth_off"); };
live.invite = () => request("/api/invite", { auth: true });
demo.invite = async () => ({ code: demoEmail()?.split("@")[0] || "you", count: 3, bonusMb: 300, perFriendMb: 100, friendMb: 50, maxRewards: 10 });
live.wrapped = (year) => request(`/api/wrapped${year ? `?year=${year}` : ""}`, { auth: true });
demo.wrapped = async () => ({
  year: new Date().getFullYear(), email: demoEmail(), memberSince: Date.now() - 200 * 86400000, daysWithUs: 200,
  received: 1284, sent: 213, starred: 31, attachments: 96, attachmentBytes: 312e6,
  topSenders: [{ name: "Wolt", addr: "info@wolt.com", count: 142 }, { name: "Google", addr: "no-reply@accounts.google.com", count: 88 }, { name: "Noa", addr: "noa@ranilix.com", count: 41 }],
  months: [40, 62, 81, 77, 95, 120, 133, 101, 110, 150, 205, 110], busiestMonth: 11, busiestWeekday: 2, busiestHour: 21,
  busiestDay: { day: `${new Date().getFullYear()}-11-03`, count: 37 }, tempAddresses: 7, siteAddresses: 12, shieldCaught: 318,
  driveFiles: 64, driveBytes: 1.8e9, driveShared: 9, receipts: 23, receiptsIls: 2840, events: 18, mochiChats: 54, topPercent: 8,
});
live.sessions = () => request("/api/sessions", { auth: true });
live.revokeSession = (id) => request(`/api/sessions/${id}`, { method: "DELETE", auth: true });
live.revokeOtherSessions = () => request("/api/sessions", { method: "DELETE", auth: true });
demo.sessions = async () => ({ sessions: [{ id: "demo", device: "computer", os: "Windows", osVersion: "", model: "", browser: "Chrome", ip: "127.0.0.1", country: "IL", city: "Tel Aviv", region: "Tel Aviv District", timezone: "Asia/Jerusalem", network: "Demo ISP", createdAt: Date.now() - 86400000, lastSeen: Date.now(), current: true }] });
demo.revokeSession = async () => ({ ok: true });
demo.revokeOtherSessions = async () => ({ ok: true, count: 0 });
live.getSkin = () => request("/api/skin", { auth: true });
live.aiChat = () => request("/api/ai/chat", { auth: true });
live.receipts = (month) => request(`/api/receipts${month ? `?month=${encodeURIComponent(month)}` : ""}`, { auth: true });
live.receiptsScan = () => request("/api/receipts/scan", { method: "POST", auth: true });
live.receiptsSettings = (summary) => request("/api/receipts/settings", { method: "PUT", body: { summary }, auth: true });
live.receiptsSendSummary = (month) => request("/api/receipts/summary", { method: "POST", body: { month }, auth: true });
live.receiptUpdate = (id, patch) => request(`/api/receipts/${encodeURIComponent(id)}`, { method: "PATCH", body: patch, auth: true });
live.summarize = (id, lang) => request(`/api/messages/${encodeURIComponent(id)}/summary`, { method: "POST", body: { lang }, auth: true });
demo.summarize = async (id, lang) => { await delay(900); return { count: 1, summary: lang === "he" ? "- זה סיכום לדוגמה (בגרסת ההדגמה).\n- באתר האמיתי ה-AI מסכם את כל השרשור." : "- This is a sample summary (demo).\n- On the live site the AI summarizes the whole thread." }; };
live.events = (from, to) => request(`/api/events?from=${from}&to=${to}`, { auth: true });
live.eventCreate = (body) => request("/api/events", { method: "POST", body, auth: true });
live.eventUpdate = (id, body) => request(`/api/events/${encodeURIComponent(id)}`, { method: "PATCH", body, auth: true });
live.eventDelete = (id) => request(`/api/events/${encodeURIComponent(id)}`, { method: "DELETE", auth: true });
live.aiSend = (text) => request("/api/ai/chat", { method: "POST", body: { text }, auth: true });
live.aiClear = () => request("/api/ai/chat", { method: "DELETE", auth: true });
live.saveSkin = (body) => request("/api/skin", { method: "PUT", body, auth: true });
live.uploadSkinBackground = (file) => request("/api/skin/background", { method: "POST", form: file, headers: { "Content-Type": file.type || "image/jpeg" }, auth: true });
live.removeSkinBackground = () => request("/api/skin/background", { method: "DELETE", auth: true });
live.uploadSkinSticker = (file) => request("/api/skin/sticker", { method: "POST", form: file, headers: { "Content-Type": file.type || "image/png" }, auth: true });
live.removeSkinSticker = () => request("/api/skin/sticker", { method: "DELETE", auth: true });
live.getAnnouncement = () => request("/api/announcement");
// Cheap "is there new mail?" check: returns the id of the newest message.
live.checkLatest = async () => (await request("/api/check", { auth: true })).latest;
demo.checkLatest = async () => {
  const box = loadMailbox(demoEmail());
  return box.length ? String(box.reduce((a, m) => (m.date > a.date ? m : a)).id) : null;
};

// "Connect Google": read the user's Gmail inside Ranilix (needs the live server).
live.googleStatus = () => request("/api/google/status", { auth: true });
live.googleStart = (returnTo) => request("/api/google/start", { method: "POST", body: { returnTo }, auth: true });
live.googleDisconnect = () => request("/api/google/disconnect", { method: "POST", auth: true });
live.gmailList = ({ q = "", pageToken = "" } = {}) =>
  request(`/api/google/messages?${new URLSearchParams({ ...(q && { q }), ...(pageToken && { pageToken }) })}`, { auth: true });
live.gmailGet = (id) => request(`/api/google/messages/${encodeURIComponent(id)}`, { auth: true });
demo.googleStatus = async () => ({ configured: false, connected: false, email: "", demo: true });
demo.googleStart = async () => { throw new ApiError("", "google_not_configured"); };
demo.googleDisconnect = async () => ({ ok: true });
demo.gmailList = async () => ({ messages: [], nextPageToken: null });
demo.gmailGet = async () => { throw new ApiError("", "google_not_connected"); };

// Account settings, reports and push notifications
live.getProfile = () => request("/api/profile", { auth: true });
live.updateProfile = (patch) => request("/api/profile", { method: "PUT", body: patch, auth: true });
live.setAvatar = (dataUrl) => request("/api/profile/avatar", { method: "PUT", body: { dataUrl }, auth: true });
live.removeAvatar = () => request("/api/profile/avatar", { method: "DELETE", auth: true });
live.changePassword = (current, next) => request("/api/account/password", { method: "POST", body: { current, next }, auth: true });
live.deleteAccount = (password) => request("/api/account/delete", { method: "POST", body: { password }, auth: true });
live.sendReport = (report) => request("/api/reports", { method: "POST", body: report, auth: true });
live.pushKey = async () => (await request("/api/push/key")).publicKey;
live.pushSubscribe = (endpoint) => request("/api/push/subscribe", { method: "POST", body: { endpoint }, auth: true });
live.pushUnsubscribe = (endpoint) => request("/api/push/unsubscribe", { method: "POST", body: { endpoint }, auth: true });

// Demo: settings live in this browser.
const DEMO_PROFILE = (email) => `ranilix.demo.profile.${email}`;
const demoProfile = () => {
  try { return { displayName: "", signature: "", avatar: null, ...JSON.parse(localStorage.getItem(DEMO_PROFILE(demoEmail())) || "{}") }; } catch { return { displayName: "", signature: "", avatar: null }; }
};
const saveDemoProfile = (p) => { try { localStorage.setItem(DEMO_PROFILE(demoEmail()), JSON.stringify(p)); } catch { /* ignore */ } };
const publicProfile = (p) => ({ displayName: p.displayName, signature: p.signature, promoFooter: p.promoFooter !== false, hasAvatar: !!p.avatar, updatedAt: p.updatedAt || 0, avatar: p.avatar || null });
demo.getProfile = async () => publicProfile(demoProfile());
demo.updateProfile = async (patch) => { const p = { ...demoProfile(), ...patch, updatedAt: Date.now() }; saveDemoProfile(p); return publicProfile(p); };
demo.setAvatar = async (dataUrl) => { const p = { ...demoProfile(), avatar: dataUrl, updatedAt: Date.now() }; saveDemoProfile(p); return publicProfile(p); };
demo.removeAvatar = async () => { const p = { ...demoProfile(), avatar: null, updatedAt: Date.now() }; saveDemoProfile(p); return publicProfile(p); };
demo.changePassword = async (current, next) => { await delay(400); if (!current) throw new ApiError("", "wrong_password"); if (!next || next.length < 8) throw new ApiError("", "weak_password"); return { ok: true }; };
demo.deleteAccount = async (password) => { await delay(400); if (!password) throw new ApiError("", "wrong_password"); try { localStorage.removeItem(DEMO_PROFILE(demoEmail())); } catch { /* ignore */ } return { ok: true }; };
demo.sendReport = async ({ message }) => { await delay(400); if (String(message || "").trim().length < 5) throw new ApiError("", "report_short"); return { ok: true }; };
demo.pushKey = async () => null;
demo.pushSubscribe = async () => ({ ok: true });
demo.pushUnsubscribe = async () => ({ ok: true });

// Help window chat. Visitors who aren't logged in get a key from the server the first time they write.
const SUPPORT_KEY = "ranilix.support.key";
const supportOpts = () => {
  const headers = {};
  try { const k = localStorage.getItem(SUPPORT_KEY); if (k) headers["X-Support-Key"] = k; } catch { /* ignore */ }
  return { headers, auth: !!getSession()?.token };
};
live.supportInfo = () => request("/api/support/info");
live.supportThreads = () => request("/api/support/threads", supportOpts());
live.supportThread = (id, after = 0) => request(`/api/support/threads/${id}${after ? `?after=${after}` : ""}`, supportOpts());
live.supportStart = async (payload) => {
  const res = await request("/api/support/threads", { ...supportOpts(), method: "POST", body: payload });
  if (res.guestKey) { try { localStorage.setItem(SUPPORT_KEY, res.guestKey); } catch { /* ignore */ } }
  return res;
};
live.supportSend = (id, message) => request(`/api/support/threads/${id}/messages`, { ...supportOpts(), method: "POST", body: { message } });
live.supportRate = (id, rating) => request(`/api/support/threads/${id}/rate`, { ...supportOpts(), method: "POST", body: { rating } });
demo.supportInfo = supportDemo.info;
demo.supportThreads = async () => supportDemo.userThreads(demoEmail());
demo.supportThread = async (id) => supportDemo.userThread(demoEmail(), id);
demo.supportStart = async (payload) => supportDemo.start(demoEmail(), payload);
demo.supportSend = async (id, message) => supportDemo.send(demoEmail(), id, message);
demo.supportRate = async (id, rating) => supportDemo.rate(demoEmail(), id, rating);

// Auto-reply and temporary addresses
live.getAutoReply = () => request("/api/auto-reply", { auth: true });
live.saveAutoReply = (data) => request("/api/auto-reply", { method: "PUT", body: data, auth: true });
live.tempList = () => request("/api/temp", { auth: true });
live.tempCreate = (hours, label) => request("/api/temp", { method: "POST", body: { hours, label }, auth: true });
live.tempExtend = (address, hours) => request(`/api/temp/${encodeURIComponent(address.split("@")[0])}/extend`, { method: "POST", body: { hours }, auth: true });
live.tempDelete = (address) => request(`/api/temp/${encodeURIComponent(address.split("@")[0])}`, { method: "DELETE", auth: true });

const demoKey = (k) => `ranilix.demo.${k}.${demoEmail()}`;
const demoRead = (k, fallback) => { try { return JSON.parse(localStorage.getItem(demoKey(k)) || "null") ?? fallback; } catch { return fallback; } };
const demoWrite = (k, v) => { try { localStorage.setItem(demoKey(k), JSON.stringify(v)); } catch { /* ignore */ } };
demo.getAutoReply = async () => demoRead("autoreply", { enabled: false, subject: "", body: "", startsAt: null, endsAt: null, updatedAt: 0 });
demo.saveAutoReply = async (d) => {
  await delay(300);
  if (d.enabled && String(d.body || "").trim().length < 2) throw new ApiError("", "autoreply_empty");
  if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) throw new ApiError("", "autoreply_dates");
  const v = { enabled: !!d.enabled, subject: String(d.subject || ""), body: String(d.body || "").trim(), startsAt: d.startsAt || null, endsAt: d.endsAt || null, updatedAt: Date.now() };
  demoWrite("autoreply", v);
  return v;
};
const demoTemps = () => demoRead("temp", []).filter((a) => a.expiresAt > Date.now());
demo.tempList = async () => ({ allowed: true, max: 5, addresses: demoTemps().sort((a, b) => b.createdAt - a.createdAt) });
demo.tempCreate = async (hours, label) => {
  await delay(300);
  const list = demoTemps();
  if (list.length >= 5) throw new ApiError("", "temp_limit", { max: 5 });
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  const local = `tmp-${Array.from({ length: 8 }, () => abc[Math.floor(Math.random() * abc.length)]).join("")}`;
  const now = Date.now();
  const a = { address: `${local}@${BRAND.domain}`, label: String(label || "").slice(0, 40), createdAt: now, expiresAt: now + hours * 3600 * 1000, received: 0 };
  demoWrite("temp", [a, ...list]);
  return a;
};
demo.tempExtend = async (address, hours) => {
  const list = demoTemps();
  const a = list.find((x) => x.address === address);
  if (!a) throw new ApiError("", "temp_not_found");
  a.expiresAt = Math.min(Math.max(Date.now(), a.expiresAt) + hours * 3600 * 1000, Date.now() + 30 * 24 * 3600 * 1000);
  demoWrite("temp", list);
  return a;
};
demo.tempDelete = async (address) => { demoWrite("temp", demoTemps().filter((x) => x.address !== address)); return { ok: true }; };

// Drive
live.driveLock = (id, password) => request(`/api/drive/${id}/lock`, { method: "POST", body: { password }, auth: true });
live.driveRemoveLock = async (id, password) => { const r = await request(`/api/drive/${id}/lock`, { method: "DELETE", body: { password }, auth: true }); forgetUnlock(id); return r; };
live.driveUnlock = async (id, password) => { const r = await request(`/api/drive/${id}/unlock`, { method: "POST", body: { password }, auth: true }); saveUnlock(id, r.token, r.expiresAt); return r; };
demo.driveLock = async (id, password) => { if (String(password || "").length < 4) throw new ApiError("", "drive_lock_short"); const d = demoDrive(); const it = d.items.find((i) => i.id === id); if (it) { it.locked = true; it.lockPw = password; demoDriveSave(d); } return { ok: true }; };
demo.driveRemoveLock = async (id, password) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); if (it?.lockPw !== password) throw new ApiError("", "drive_lock_wrong"); it.locked = false; delete it.lockPw; demoDriveSave(d); forgetUnlock(id); return { ok: true }; };
demo.driveUnlock = async (id, password) => { const it = demoDrive().items.find((i) => i.id === id); if (it?.lockPw !== password) throw new ApiError("", "drive_lock_wrong"); saveUnlock(id, `demo${id}`.padEnd(40, "0"), Date.now() + 30 * 60000); return { ok: true }; };
live.driveList = (folder) => request(`/api/drive${folder ? `?folder=${encodeURIComponent(folder)}` : ""}`, { auth: true });
live.driveFolders = () => request("/api/drive/folders", { auth: true });
live.driveAddVideoLink = (url, parent) => request("/api/drive/video-link", { method: "POST", body: { url, parent }, auth: true });
demo.driveAddVideoLink = async () => { await delay(400); throw new ApiError("", "drive_vlink_demo"); };
live.driveCreateFolder = (name, parent) => request("/api/drive/folder", { method: "POST", body: { name, parent }, auth: true });
live.driveRename = (id, name) => request(`/api/drive/${id}`, { method: "PATCH", body: { name }, auth: true });
live.driveSetCover = (id, file) => request(`/api/drive/${id}/cover`, { method: "POST", form: file, headers: { "Content-Type": file.type || "image/png" }, auth: true });
live.driveRemoveCover = (id) => request(`/api/drive/${id}/cover`, { method: "DELETE", auth: true });
demo.driveSetCover = async (id, file) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); if (it) { it.cover = await readAsDataUrl(file); demoDriveSave(d); } return { cover: it?.cover || null }; };
demo.driveRemoveCover = async (id) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); if (it) { delete it.cover; demoDriveSave(d); } return { ok: true }; };
live.driveMove = (id, parent) => request(`/api/drive/${id}`, { method: "PATCH", body: { parent }, auth: true });
live.driveDelete = (id) => request(`/api/drive/${id}`, { method: "DELETE", auth: true });
live.driveShare = (id, on) => request(`/api/drive/${id}/share`, { method: "POST", body: { on }, auth: true });
live.driveShareReset = (id) => request(`/api/drive/${id}/share`, { method: "POST", body: { reset: true }, auth: true });
live.driveSaveAttachment = (attachmentId, parent = null) => request("/api/drive/from-attachment", { method: "POST", body: { attachmentId, parent }, auth: true });
live.driveDownload = async (id, view = false) => (await request(`/api/drive/${id}/download${view ? "?view=1" : ""}`, { auth: true, raw: true })).blob();
// The link people get opens a download page on the site (/share?f=…), which then fetches the file from the server.
const sharePage = (token) => `${window.location.origin}${import.meta.env.BASE_URL || "/"}share?f=${token}`;
live.driveShareUrl = sharePage;
live.sharedInfo = (token, k) => request(`/api/drive/s/${encodeURIComponent(token)}/info${k ? `?k=${encodeURIComponent(k)}` : ""}`);
live.sharedRequest = (token, body) => request(`/api/drive/s/${encodeURIComponent(token)}/request`, { method: "POST", body });
live.driveShareMode = (id, viewOnly) => request(`/api/drive/${encodeURIComponent(id)}/share-mode`, { method: "POST", body: { viewOnly }, auth: true });
live.driveShareRequests = (id) => request(`/api/drive/${encodeURIComponent(id)}/requests`, { auth: true });
live.driveShareDecide = (id, rid, status) => request(`/api/drive/${encodeURIComponent(id)}/requests/${encodeURIComponent(rid)}`, { method: "POST", body: { status }, auth: true });
const qs = (o) => { const q = Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v === true ? 1 : v)}`).join("&"); return q ? `?${q}` : ""; };
live.sharedFileUrl = (token, view = false, k = "") => `${API_URL}/api/drive/s/${encodeURIComponent(token)}${qs({ view, k })}`;
live.driveShareVisits = (id) => request(`/api/drive/${encodeURIComponent(id)}/visits`, { auth: true });
live.driveShareBlocks = (id) => request(`/api/drive/${encodeURIComponent(id)}/blocks`, { auth: true });
live.driveShareBlock = (id, visitor, label) => request(`/api/drive/${encodeURIComponent(id)}/block`, { method: "POST", body: { visitor, label }, auth: true });
live.driveShareUnblock = (id, blockId) => request(`/api/drive/${encodeURIComponent(id)}/blocks/${encodeURIComponent(blockId)}`, { method: "DELETE", auth: true });
live.sharedAppeal = (token, body) => request(`/api/drive/s/${encodeURIComponent(token)}/appeal`, { method: "POST", body });
live.sharedList = (token, sub) => request(`/api/drive/s/${encodeURIComponent(token)}/list${sub ? `?sub=${encodeURIComponent(sub)}` : ""}`);
live.sharedItemUrl = (token, id, view = false, thumb = false, k = "") => `${API_URL}/api/drive/s/${encodeURIComponent(token)}/file/${encodeURIComponent(id)}${qs({ view, thumb: view && thumb, k })}`;
live.sharedFetch = async (token) => (await request(`/api/drive/s/${encodeURIComponent(token)}?view=1`, { raw: true })).blob();
/** Send one request with upload progress (fetch can't report upload progress, XHR can). */
function xhrSend(method, path, body, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API_URL}${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${getSession()?.token || ""}`);
    if (unlockHeader()) xhr.setRequestHeader("X-Drive-Unlock", unlockHeader());
    if (contentType) xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded); };
    xhr.onerror = () => reject(new ApiError("Can't reach the server.", "network"));
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || "{}"); } catch { /* ignore */ }
      if (xhr.status === 401) return reject(new AuthError(data.error || "", "session"));
      if (xhr.status >= 400) return reject(new ApiError(data.error || "", data.code || "generic", data.params));
      resolve(data);
    };
    xhr.send(body);
  });
}
const SINGLE_UPLOAD_MAX = 90 * 1024 * 1024;
/** Big files go up in parts (each part retried up to 3 times), small ones in one request. */
live.driveUpload = async (file, parent, onProgress) => {
  if (file.size <= SINGLE_UPLOAD_MAX) return live.driveUploadOne(file, parent, onProgress);
  const start = await request("/api/drive/upload/start", { method: "POST", auth: true, body: { name: file.name, size: file.size, mime: file.type || "application/octet-stream", parent } });
  // Three parts at a time (faster on a good connection); each part is retried up to 3 times.
  const parts = [];
  const loaded = new Map(); // part number -> bytes sent so far
  const report = () => onProgress?.([...loaded.values()].reduce((a, b) => a + b, 0) / file.size);
  let next = 1;
  let failed = null;
  const worker = async () => {
    while (!failed && next <= start.parts) {
      const n = next++;
      const chunk = file.slice((n - 1) * start.partSize, n * start.partSize);
      for (let attempt = 1; ; attempt++) {
        try {
          const r = await xhrSend("PUT", `/api/drive/upload/${start.uploadId}/part?n=${n}`, chunk, "application/octet-stream", (l) => { loaded.set(n, l); report(); });
          parts.push({ partNumber: r.partNumber, etag: r.etag });
          loaded.set(n, chunk.size);
          report();
          break;
        } catch (e) {
          if (attempt >= 3 || e instanceof AuthError) { failed = e; return; }
          loaded.set(n, 0);
          await delay(1500 * attempt);
        }
      }
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
    if (failed) throw failed;
    return await request(`/api/drive/upload/${start.uploadId}/complete`, { method: "POST", auth: true, body: { parts } });
  } catch (e) {
    request(`/api/drive/upload/${start.uploadId}/abort`, { method: "POST", auth: true }).catch(() => {});
    throw e;
  }
};
/** Short-lived addresses for many files at once (gallery thumbnails): { id: url }. */
live.driveLinks = async (ids) => {
  const { links } = await request("/api/drive/links", { method: "POST", auth: true, body: { ids } });
  return Object.fromEntries(Object.entries(links).map(([id, p]) => [id, `${API_URL}${p}?view=1`]));
};
/** A short-lived address for the file (video player src, or a direct download). */
live.driveLink = async (id, view = false) => `${API_URL}${(await request(`/api/drive/${id}/link`, { method: "POST", auth: true })).path}${view ? "?view=1" : ""}`;
live.driveUploadOne = (file, parent, onProgress) => new Promise((resolve, reject) => {
  const xhr = new XMLHttpRequest();
  const q = new URLSearchParams({ name: file.name });
  if (parent) q.set("parent", parent);
  xhr.open("POST", `${API_URL}/api/drive/upload?${q}`);
  xhr.setRequestHeader("Authorization", `Bearer ${getSession()?.token || ""}`);
  if (unlockHeader()) xhr.setRequestHeader("X-Drive-Unlock", unlockHeader());
  xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
  xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
  xhr.onerror = () => reject(new ApiError("Can't reach the server.", "network"));
  xhr.onload = () => {
    let data = {};
    try { data = JSON.parse(xhr.responseText || "{}"); } catch { /* ignore */ }
    if (xhr.status === 401) return reject(new AuthError(data.error || "", "session"));
    if (xhr.status >= 400) return reject(new ApiError(data.error || "", data.code || "generic", data.params));
    resolve(data);
  };
  xhr.send(file);
});

// Demo drive: kept in this browser (small files only).
const DEMO_DRIVE_MAX = 1024 * 1024;
const demoDrive = () => demoRead("drive", { seq: 1, items: [] });
const demoDriveSave = (d) => demoWrite("drive", d);
const demoUsage = (d) => ({ used: d.items.filter((i) => !i.folder).reduce((s2, i) => s2 + i.size, 0), quota: 5 * 1024 * 1024, maxFile: DEMO_DRIVE_MAX, backend: "demo" });
const demoPub = ({ data, parent, lockPw, ...i }) => i;
demo.driveList = async (folder = null) => {
  const d = demoDrive();
  for (let f = d.items.find((i) => i.id === folder); f; f = d.items.find((i) => i.id === f.parent)) {
    if (f.locked && !isUnlocked(f.id)) throw new ApiError("", "drive_locked", { folder: f.id, name: f.name });
  }
  const path = [];
  for (let f = d.items.find((i) => i.id === folder); f; f = d.items.find((i) => i.id === f.parent)) path.unshift({ id: f.id, name: f.name });
  const items = d.items.filter((i) => (i.parent || null) === (folder || null))
    .sort((a, b) => (b.folder - a.folder) || a.name.localeCompare(b.name));
  return { items: items.map(demoPub), path, ...demoUsage(d) };
};
demo.driveFolders = async () => ({ folders: demoDrive().items.filter((i) => i.folder).map((i) => ({ id: i.id, name: i.name, parent: i.parent || null })) });
const demoAdd = (d, item) => { const now = Date.now(); const it = { id: String(d.seq++), createdAt: now, updatedAt: now, shared: false, shareToken: null, mime: "", size: 0, ...item }; d.items.push(it); return it; };
demo.driveCreateFolder = async (name, parent) => {
  if (!String(name || "").trim()) throw new ApiError("", "drive_name");
  const d = demoDrive(); const it = demoAdd(d, { name: String(name).trim().slice(0, 120), folder: true, parent: parent || null }); demoDriveSave(d); return demoPub(it);
};
demo.driveUpload = async (file, parent, onProgress) => {
  if (file.size > DEMO_DRIVE_MAX) throw new ApiError("", "drive_file_big", { max: 1 });
  const d = demoDrive();
  if (demoUsage(d).used + file.size > demoUsage(d).quota) throw new ApiError("", "drive_full", { quota: 5 });
  onProgress?.(0.5);
  const data = await readAsDataUrl(file);
  onProgress?.(1);
  const it = demoAdd(d, { name: file.name, folder: false, parent: parent || null, size: file.size, mime: file.type, data });
  demoDriveSave(d);
  return { item: demoPub(it), ...demoUsage(d) };
};
demo.driveRename = async (id, name) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); if (it) it.name = String(name).trim().slice(0, 120); demoDriveSave(d); return demoPub(it); };
demo.driveMove = async (id, parent) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); if (it) it.parent = parent || null; demoDriveSave(d); return demoPub(it); };
demo.driveDelete = async (id) => {
  const d = demoDrive();
  const gone = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const i of d.items) if (i.parent && gone.has(i.parent) && !gone.has(i.id)) { gone.add(i.id); grew = true; } }
  d.items = d.items.filter((i) => !gone.has(i.id));
  demoDriveSave(d);
  return { ok: true, ...demoUsage(d) };
};
demo.driveShare = async (id, on) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); it.shared = !!on; it.shareToken = on ? Math.random().toString(16).slice(2).padEnd(32, "0") : null; demoDriveSave(d); return demoPub(it); };
demo.driveShareReset = async (id) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); it.shareToken = Math.random().toString(16).slice(2).padEnd(32, "0"); demoDriveSave(d); return demoPub(it); };
demo.driveSaveAttachment = async () => { throw new ApiError("", "drive_demo"); };
demo.driveLinks = async (ids) => Object.fromEntries(demoDrive().items.filter((i) => ids.includes(i.id) && i.data).map((i) => [i.id, i.data]));
demo.driveLink = async (id) => { const it = demoDrive().items.find((i) => i.id === id); return it?.data || "#"; };
demo.driveDownload = async (id) => { const it = demoDrive().items.find((i) => i.id === id); return (await fetch(it.data)).blob(); };
demo.driveShareUrl = sharePage;
const demoShared = (token) => {
  const it = demoDrive().items.find((i) => i.shareToken === token);
  if (!it) throw new ApiError("", "drive_link_gone");
  return it;
};
demo.sharedInfo = async (token) => { const it = demoShared(token); const vo = { viewOnly: !!it.viewOnly, access: it.viewOnly ? "none" : "approved" }; if (it.folder) return { folder: true, name: it.name, count: demoDrive().items.filter((i) => i.parent === it.id).length, sharedAt: it.updatedAt, ...vo }; return { name: it.name, size: it.size, mime: it.mime, sharedAt: it.updatedAt, viewable: true, ...vo }; };
demo.sharedFileUrl = (token) => { try { return demoShared(token).data; } catch { return "#"; } };
demo.driveShareMode = async (id, viewOnly) => { const d = demoDrive(); const it = d.items.find((i) => i.id === id); if (it) it.viewOnly = !!viewOnly; demoDriveSave(d); return { viewOnly: !!viewOnly }; };
demo.driveShareRequests = async () => ({ requests: [] });
demo.driveShareDecide = async (id, rid, status) => ({ ok: true, status });
demo.sharedRequest = async () => ({ key: "0".repeat(32), status: "pending" });
demo.driveShareVisits = async () => ({ summary: { people: 0, opens: 0, views: 0, downloads: 0 }, visits: [] });
demo.driveShareBlocks = async () => ({ blocks: [] });
demo.driveShareBlock = async () => ({ ok: true });
demo.driveShareUnblock = async () => ({ ok: true });
demo.sharedAppeal = async () => ({ ok: true, appealed: true });
demo.sharedList = async (token, sub) => {
  const root = demoShared(token); const d = demoDrive();
  const byId = (id) => d.items.find((i) => i.id === id);
  const path = [];
  if (sub) { let c = byId(sub); while (c && c.id !== root.id) { path.unshift({ id: c.id, name: c.name }); c = byId(c.parent); } if (!c) throw new ApiError("", "drive_not_found"); }
  const at = sub || root.id;
  return { name: root.name, path, items: d.items.filter((i) => i.parent === at).sort((a, b) => (b.folder - a.folder) || a.name.localeCompare(b.name)).map(demoPub) };
};
demo.sharedItemUrl = (token, id) => demoDrive().items.find((i) => i.id === id)?.data || "#";
demo.sharedFetch = async (token) => (await fetch(demoShared(token).data)).blob();

const api = DEMO_MODE ? demo : live;

export const {
  checkUsernameAvailable, signUp, logIn, logOut,
  listMessages, updateMessage, deleteMessage, sendMessage, downloadAttachment,
  getMe, discordConnect, getAnnouncement, checkLatest, getSkin, saveSkin, aiChat, aiSend, aiClear, receipts, receiptsScan, receiptsSettings, receiptsSendSummary, receiptUpdate, summarize, events, eventCreate, eventUpdate, eventDelete, uploadSkinBackground, removeSkinBackground, uploadSkinSticker, removeSkinSticker,
  googleStatus, googleStart, googleDisconnect, gmailList, gmailGet,
  getProfile, updateProfile, setAvatar, removeAvatar, changePassword, deleteAccount, sendReport,
  sessions, revokeSession, revokeOtherSessions, wrapped, invite,
  pushKey, pushSubscribe, pushUnsubscribe,
  supportInfo, supportThreads, supportThread, supportStart, supportSend, supportRate,
  getAutoReply, saveAutoReply, tempList, tempCreate, tempExtend, tempDelete,
  driveList, driveFolders, driveCreateFolder, driveAddVideoLink, driveLock, driveUnlock, driveRemoveLock, driveRename, driveMove, driveDelete, driveShare, driveShareReset, driveSaveAttachment, driveSetCover, driveRemoveCover,
  driveDownload, driveShareUrl, driveUpload, driveLink, driveLinks, sharedInfo, sharedFileUrl, sharedFetch, sharedList, sharedItemUrl, driveShareVisits, driveShareBlocks, driveShareBlock, driveShareUnblock, sharedRequest, sharedAppeal, driveShareMode, driveShareRequests, driveShareDecide,
} = api;

// Invite links (?ref=name) are remembered for a week, so the bonus still counts if the friend browses first.
const REF_KEY = "ranilix.ref";
export function captureRef() {
  try {
    const r = new URLSearchParams(window.location.search).get("ref");
    if (r && /^[a-z0-9._-]{1,40}$/i.test(r)) localStorage.setItem(REF_KEY, JSON.stringify({ r: r.toLowerCase(), at: Date.now() }));
  } catch { /* ignore */ }
}
function readRef() {
  try {
    const v = JSON.parse(localStorage.getItem(REF_KEY) || "null");
    return v && Date.now() - v.at < 7 * 864e5 ? v.r : undefined;
  } catch { return undefined; }
}

// A random id for this browser, sent only at sign-up so one person can't open endless accounts.
function deviceId() {
  try {
    let id = localStorage.getItem("ranilix.device");
    if (!id || !/^[a-z0-9]{16,64}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem("ranilix.device", id);
    }
    return id;
  } catch { return undefined; }
}

const browserTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };

// Stable for one computer + browser even in incognito, so a single person can't open endless accounts.
async function fingerprint() {
  try {
    const n = navigator, sc = window.screen;
    const raw = [n.userAgent, n.language, (n.languages || []).join(","), n.platform, n.hardwareConcurrency, n.deviceMemory, sc.width, sc.height, sc.colorDepth, window.devicePixelRatio, browserTimeZone(), new Date().getTimezoneOffset()].join("|");
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(buf).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return undefined; }
}

// "Hardware id": the same for one computer in every browser (Chrome, Edge, Firefox…), even after clearing data.
// Built from the graphics card model, CPU cores, screen size, OS and time zone. Websites can't read the real
// Windows HWID, so this is the closest thing. Phones and generic graphics chips are skipped: too many identical
// devices share those, and banning one would block strangers.
async function hardwareId() {
  try {
    const ua = navigator.userAgent;
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
    if (mobile) return "";
    const os = /Windows/i.test(ua) ? "win" : /Mac OS X|Macintosh/i.test(ua) ? "mac" : /CrOS/i.test(ua) ? "cros" : /Linux/i.test(ua) ? "linux" : "other";
    const gl = document.createElement("canvas").getContext("webgl") || document.createElement("canvas").getContext("experimental-webgl");
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    let gpu = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "").toLowerCase();
    const angle = gpu.match(/angle \([^,]*,\s*(.+?)(?:\s*\(0x[0-9a-f]+\))?\s*(?:direct3d|opengl|vulkan|metal|,|\)$)/);
    if (angle) gpu = angle[1];
    gpu = gpu.replace(/\(r\)|\(tm\)|\/pcie\/sse2|opengl engine|direct3d.*$|\bgraphics\b|\bseries\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
    if (!gpu || /^(apple gpu|apple m\d|mali|adreno|powervr|webkit|mesa)/.test(gpu) || /swiftshader|llvmpipe|software|basic render/.test(gpu)) return "";
    const sc = window.screen;
    const raw = ["hw1", os, gpu, navigator.hardwareConcurrency || 0, Math.max(sc.width, sc.height), Math.min(sc.width, sc.height), sc.colorDepth, browserTimeZone()].join("|");
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(buf).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return ""; }
}

// Unlocked Drive folders for this tab only (sessionStorage): closing the tab locks them again.
const UNLOCK_KEY = "ranilix.unlocks";
const readUnlocks = () => { try { const all = JSON.parse(sessionStorage.getItem(UNLOCK_KEY) || "{}"); const now = Date.now(); return Object.fromEntries(Object.entries(all).filter(([, v]) => v.exp > now)); } catch { return {}; } };
function saveUnlock(id, token, exp) { try { sessionStorage.setItem(UNLOCK_KEY, JSON.stringify({ ...readUnlocks(), [id]: { token, exp } })); } catch { /* ignore */ } }
export function forgetUnlock(id) { try { const all = readUnlocks(); delete all[id]; sessionStorage.setItem(UNLOCK_KEY, JSON.stringify(all)); } catch { /* ignore */ } }
export const isUnlocked = (id) => !!readUnlocks()[id];
function unlockHeader() { return Object.values(readUnlocks()).map((v) => v.token).join(","); }

// ---------- Passkeys: Face ID / fingerprint / Windows Hello ----------
const toB64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
export const passkeysSupported = () => typeof window !== "undefined" && !!window.PublicKeyCredential && !!navigator.credentials && !!API_URL;
// The device's own dialog was closed or timed out: not an error worth showing.
const cancelled = (e) => e?.name === "NotAllowedError" || e?.name === "AbortError";

export async function passkeyLogin(remember = true) {
  const opts = await request("/api/passkeys/login/options", { method: "POST" });
  let cred;
  try {
    cred = await navigator.credentials.get({ publicKey: { challenge: fromB64u(opts.challenge), rpId: opts.rpId, userVerification: opts.userVerification, timeout: opts.timeout, allowCredentials: [] } });
  } catch (e) { if (cancelled(e)) return null; throw new ApiError("", "passkey_login_failed"); }
  const r = cred.response;
  return request("/api/passkeys/login", { method: "POST", body: {
    id: cred.id, clientDataJSON: toB64u(r.clientDataJSON), authenticatorData: toB64u(r.authenticatorData), signature: toB64u(r.signature), remember,
  } });
}

export async function passkeyRegister(name) {
  const o = await request("/api/passkeys/register/options", { method: "POST", auth: true });
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      ...o, challenge: fromB64u(o.challenge), user: { ...o.user, id: fromB64u(o.user.id) },
      excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: fromB64u(c.id) })),
    } });
  } catch (e) {
    if (e?.name === "InvalidStateError") throw new ApiError("", "passkey_exists");
    if (cancelled(e)) return null;
    throw new ApiError("", "passkey_failed");
  }
  return request("/api/passkeys/register", { method: "POST", auth: true, body: {
    id: cred.id, clientDataJSON: toB64u(cred.response.clientDataJSON), attestationObject: toB64u(cred.response.attestationObject), name,
  } });
}
export const passkeyList = () => request("/api/passkeys", { auth: true });
export const passkeyRemove = (id) => request(`/api/passkeys/${encodeURIComponent(id)}`, { method: "DELETE", auth: true });

// ---------- Drive subtitles (Whisper on the server) ----------
export const driveCaptions = (id) => (DEMO_MODE ? Promise.resolve({ tracks: {} }) : request(`/api/drive/${id}/captions`, { auth: true }));
export const driveCaptionsSave = (id, lang, source, cues) => request(`/api/drive/${id}/captions`, { method: "PUT", body: { lang, source, cues }, auth: true });
export const driveCaptionChunk = (id, start, wav) => request(`/api/drive/${id}/captions/chunk?start=${start}`, { method: "POST", form: wav, headers: { "Content-Type": "audio/wav" }, auth: true });
export const driveCaptionsTranslate = (id, target, cues) => request(`/api/drive/${id}/captions/translate`, { method: "POST", body: { target, cues }, auth: true });
export const captionsSupported = () => !DEMO_MODE && typeof window !== "undefined" && !!(window.OfflineAudioContext || window.webkitOfflineAudioContext);
