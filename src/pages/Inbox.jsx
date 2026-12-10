import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  Forward,
  HardDrive,
  CalendarDays,
  ReceiptText,
  Headset,
  Hourglass,
  Palmtree,
  Inbox as InboxIcon,
  Loader2,
  Mail,
  Menu,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  ReplyAll,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { BRAND, DEMO_MODE } from "../config.js";
import LogoMark from "../components/LogoMark.jsx";
import SenderAvatar from "../components/SenderAvatar.jsx";
import AccountMenu from "../components/AccountMenu.jsx";
import GmailView, { GoogleMark } from "../components/GmailView.jsx";
import Preferences from "../components/Preferences.jsx";
import Compose from "../components/Compose.jsx";
import { AttachmentList } from "../components/Attachments.jsx";
import { InviteCard, SummaryCard } from "../components/MailCards.jsx";
import { EVENT_COLORS } from "../lib/money.js";
import { AnnouncementBanner } from "../components/ui.jsx";
import DiscordBonusDialog, { shouldOfferDiscord } from "../components/DiscordBonusDialog.jsx";
import LinkifiedText from "../components/LinkifiedText.jsx";
import { endSession, getSession, useSessionVersion } from "../lib/session.js";
import { useErrorText, useI18n } from "../lib/i18n.jsx";
import { enablePush, syncPush, unlinkPush } from "../lib/pwa.js";
import { applySkin, useSkin } from "../lib/skin.js";
import { Mochi } from "../components/SkinDecor.jsx";
import { events as loadEvents } from "../lib/api.js";
import { AuthError, checkLatest, deleteMessage as apiDelete, getAnnouncement, checkFiles, getAutoReply, getMe, listMessages, logOut, saveAutoReply, sendMessage, summarize, updateMessage } from "../lib/api.js";

const UNDO_MS = 7000;
const TEMP_TO = /(^|[\s,;])tmp-[a-z0-9]{8}@/i;

// New-mail check: every few seconds while the tab is visible, once a minute in the background.
const CHECK_VISIBLE_MS = 5_000;
const CHECK_HIDDEN_MS = 60_000;
const FOLDER_ICONS = { inbox: InboxIcon, starred: Star, sent: Send, trash: Trash2 };
const notificationsSupported = typeof window !== "undefined" && "Notification" in window;


/* ---------- Reply / forward helpers ---------- */

const splitAddresses = (s) => (s || "").toLowerCase().split(/[,;\s]+/).filter(Boolean);
const prefixed = (prefix, subject) => (new RegExp(`^${prefix}:`, "i").test(subject) ? subject : `${prefix}: ${subject}`);

function buildDraft(kind, m, me, t, longDate) {
  const quoteHeader = t("compose.quoteHeader", { date: longDate(m.date), name: m.from.name, email: m.from.email });
  const quoted = `\n\n${quoteHeader}\n${m.body.split("\n").map((l) => `> ${l}`).join("\n")}`;

  if (kind === "forward") {
    const header = [
      t("compose.forwardHeader"),
      `${t("compose.fwdFrom")}: ${m.from.name} <${m.from.email}>`,
      `${t("compose.fwdDate")}: ${longDate(m.date)}`,
      `${t("compose.fwdSubject")}: ${m.subject}`,
      `${t("compose.fwdTo")}: ${m.to}`,
    ].join("\n");
    return { mode: "forward", to: "", subject: prefixed("Fwd", m.subject), body: `\n\n${header}\n\n${m.body}`, forwardAttachments: m.attachments || [] };
  }

  const fromSent = m.folder === "sent" || m.from.email === me;
  let to = fromSent ? splitAddresses(m.to) : [m.from.email.toLowerCase()];
  if (kind === "replyAll") {
    to = [...new Set([...to, ...splitAddresses(m.to), m.from.email.toLowerCase()])].filter((a) => a !== me);
    if (!to.length) to = [m.from.email.toLowerCase()];
  }
  return { mode: "reply", to: to.join(", "), subject: prefixed("Re", m.subject), body: quoted };
}

/** Put the user's signature at the end of what they'll write (above any quoted message). */
function withSignature(draft, signature) {
  const sig = (signature || "").trim();
  if (!sig || draft.signed) return draft;
  return { ...draft, signed: true, body: `\n\n-- \n${sig}${draft.body || ""}` };
}

/* ---------- AI summary of a long message / thread ---------- */

const threadKey = (s) => String(s || "").replace(/^\s*((re|fw|fwd|השב|הועבר|תשובה)\s*(\[\d+\])?\s*:\s*)+/i, "").trim().toLowerCase();

function ThreadSummary({ message, messages }) {
  const { t, lang } = useI18n();
  const errorText = useErrorText();
  const [state, setState] = useState(null); // null | "busy" | { summary } | { error }
  const key = threadKey(message.subject);
  const count = key ? messages.filter((m) => m.folder !== "trash" && threadKey(m.subject) === key).length : 1;
  if (count < 2 && (message.body || "").length < 1200) return null;
  const run = async () => {
    setState("busy");
    try { setState(await summarize(message.id, lang)); } catch (e) { setState({ error: errorText(e) }); }
  };
  if (!state || state.error) {
    return (
      <div className="mt-5">
        <button onClick={run} className="inline-flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-sm font-semibold text-violet-800 hover:bg-violet-100">
          <Sparkles className="h-4 w-4" aria-hidden="true" /> {count > 1 ? t("inbox.summarizeThread", { n: count }) : t("inbox.summarize")}
        </button>
        {state?.error && <p className="mt-2 text-sm text-rose-600">{state.error}</p>}
      </div>
    );
  }
  return (
    <div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-violet-900">
        {state === "busy" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
        {state === "busy" ? t("inbox.summarizing") : t("inbox.summaryTitle")}
        {state !== "busy" && <button onClick={() => setState(null)} className="ms-auto rounded-lg p-1 text-violet-700 hover:bg-violet-100" aria-label={t("inbox.summaryClose")}><X className="h-4 w-4" /></button>}
      </p>
      {state !== "busy" && <div dir="auto" className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 [unicode-bidi:plaintext]">{state.summary}</div>}
      {state !== "busy" && <p className="mt-2 text-xs text-violet-700/80">{t("inbox.summaryNote")}</p>}
    </div>
  );
}

/* ---------- Page ---------- */

/** Remounts the inbox whenever the user switches to another saved account. */
export default function InboxPage() {
  useSessionVersion();
  const email = getSession()?.email;
  if (!email) return <Navigate to="/login" replace />;
  return <Inbox key={email} />;
}

function Inbox() {
  const { t, locale } = useI18n();
  const skin = useSkin();
  const errorText = useErrorText();
  const session = getSession();
  const navigate = useNavigate();
  const email = session?.email;

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [folder, setFolder] = useState("inbox");
  const [openId, setOpenId] = useState(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(null); // null = compose closed
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [permission, setPermission] = useState(notificationsSupported ? Notification.permission : "unsupported");

  const [isAdmin, setIsAdmin] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [autoReplyOn, setAutoReplyOn] = useState(false);
  const [tempAllowed, setTempAllowed] = useState(false);
  const [usage, setUsage] = useState(null); // { used, max } addresses for this person
  const [profile, setProfile] = useState(null); // { displayName, signature }
  const [params, setParams] = useSearchParams();
  const [banner, setBanner] = useState(null);
  const [discord, setDiscord] = useState(null); // "+5 addresses for the Discord tag" status
  const [discordOpen, setDiscordOpen] = useState(false);
  const seenIds = useRef(null);
  const tRef = useRef(t);
  tRef.current = t;

  const shortDate = useCallback((ts) => {
    const d = new Date(ts);
    if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString(locale, { month: "short", day: "numeric" });
  }, [locale]);
  const longDate = useCallback((ts) => new Date(ts).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }), [locale]);

  const handleError = useCallback((err) => {
    if (err instanceof AuthError) { endSession(email); if (!getSession()) navigate("/login", { replace: true }); return; }
    setToast(errorText(err));
  }, [navigate, errorText, email]);

  // Tell the user about mail that arrived since the last check.
  const announce = useCallback((list) => {
    const seen = seenIds.current;
    seenIds.current = new Set(list.map((m) => m.id));
    if (!seen) return; // first load: nothing is "new"
    const fresh = list.filter((m) => m.folder === "inbox" && !m.read && !seen.has(m.id) && m.from.email !== email);
    if (!fresh.length) return;
    const tt = tRef.current;
    if (document.hidden && notificationsSupported && Notification.permission === "granted") {
      for (const m of fresh.slice(0, 3)) {
        try {
          const n = new Notification(tt("inbox.newFrom", { name: m.from.name || m.from.email }), {
            body: m.subject,
            icon: `${import.meta.env.BASE_URL}favicon.svg`,
            tag: `ranilix-${m.id}`,
          });
          n.onclick = () => { window.focus(); setFolder("inbox"); setOpenId(m.id); n.close(); };
        } catch { /* some browsers only allow notifications from a service worker */ }
      }
    } else {
      setToast(tt("inbox.newFrom", { name: fresh[0].from.name || fresh[0].from.email }));
    }
  }, [email]);

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const list = await listMessages();
      setMessages(list);
      announce(list);
      setLoadError("");
    } catch (err) {
      if (err instanceof AuthError) return handleError(err);
      setLoadError(errorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [handleError, errorText, announce]);

  // Poll the cheap check endpoint; load the full list only when something new arrived.
  useEffect(() => {
    if (!email) return;
    let stopped = false;
    let timer;
    let latest;
    const tick = async () => {
      try {
        const now = await checkLatest();
        if (latest !== undefined && now !== latest) await refresh();
        latest = now;
      } catch (err) {
        if (err instanceof AuthError) return handleError(err);
      }
      if (!stopped) timer = setTimeout(tick, document.hidden ? CHECK_HIDDEN_MS : CHECK_VISIBLE_MS);
    };
    refresh().then(tick);
    const onVisible = () => { if (!document.hidden) { clearTimeout(timer); tick(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [email, refresh, handleError]);

  // Admin link (only shown to admins; the server still checks every admin request) + site banner.
  useEffect(() => {
    if (!email) return;
    getMe().then((me) => { if (me.skin) applySkin(me.skin); setIsAdmin(!!me.isAdmin); setIsStaff(!!me.isStaff); setAutoReplyOn(!!me.autoReplyOn); setTempAllowed(!!me.tempAllowed); if (me.accounts) setUsage(me.accounts); if (me.profile) setProfile(me.profile);
      if (me.discord) {
        setDiscord(me.discord);
        if (!me.isAdmin && shouldOfferDiscord(me.discord)) setTimeout(() => setDiscordOpen(true), 1500);
      }
    }).catch(() => {});
    syncPush();
    getAnnouncement().then((a) => {
      let dismissed = "";
      try { dismissed = sessionStorage.getItem("ranilix.banner.dismissed") || ""; } catch { /* ignore */ }
      if (a.enabled && a.text && a.text !== dismissed) setBanner(a);
    }).catch(() => {});
  }, [email]);

  // Back from "Connect Discord": say how it went and show the next step.
  useEffect(() => {
    const result = params.get("discord");
    if (!result) return;
    setToast(t(result === "linked" ? "discordBonus.linkedToast" : result === "cancelled" ? "discordBonus.cancelledToast" : "discordBonus.errorToast"));
    if (result === "linked") setDiscordOpen(true);
    const next = new URLSearchParams(params);
    next.delete("discord");
    setParams(next, { replace: true });
  }, [params, setParams, t]);

  // Coming from another page with ?open=<message id> (e.g. a receipt): open that message.
  useEffect(() => {
    const want = params.get("open");
    if (!want || !messages.length) return;
    const m = messages.find((x) => x.id === want);
    if (m) { setFolder(m.folder === "sent" ? "sent" : m.folder === "trash" ? "trash" : "inbox"); setOpenId(m.id); }
    setParams({}, { replace: true });
  }, [params, messages, setParams]);

  // The next thing in the calendar, shown under the menu.
  const [nextEvent, setNextEvent] = useState(null);
  useEffect(() => {
    const now = Date.now();
    loadEvents(now, now + 14 * 24 * 3600 * 1000).then((r) => setNextEvent(r.events.find((e) => e.end >= now) || null)).catch(() => {});
  }, [email]);
  const nextEventWhen = nextEvent ? (() => {
    const d = new Date(nextEvent.start);
    const today = new Date();
    const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1);
    const day = d.toDateString() === today.toDateString() ? t("calendar.todayShort") : d.toDateString() === tomorrow.toDateString() ? t("calendar.tomorrow") : d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
    return nextEvent.allDay ? day : `${day} · ${d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}`;
  })() : "";

  // Back from Google's sign-in screen: open the Gmail folder and say how it went.
  useEffect(() => {
    const result = params.get("gmail");
    if (!result) return;
    setFolder("gmail");
    const key = { connected: "connectedToast", cancelled: "cancelledToast", noscope: "noscopeToast" }[result] || "errorToast";
    setToast(tRef.current(`gmail.${key}`));
    setParams({}, { replace: true });
  }, [params, setParams]);

  const dismissBanner = () => {
    try { sessionStorage.setItem("ranilix.banner.dismissed", banner.text); } catch { /* ignore */ }
    setBanner(null);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const unread = useMemo(() => messages.filter((m) => m.folder === "inbox" && !m.read).length, [messages]);

  // Unread count in the browser tab, e.g. "(3) Inbox · Ranilix".
  useEffect(() => {
    const original = document.title;
    document.title = `${unread ? `(${unread}) ` : ""}${t("inbox.title")} · ${BRAND.short}`;
    return () => { document.title = original; };
  }, [unread, t]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages
      .filter((m) => (folder === "starred" ? m.starred && m.folder !== "trash" : m.folder === folder))
      .filter((m) => !q || [m.subject, m.body, m.from.name, m.from.email, m.to, ...(m.attachments || []).map((a) => a.filename)].join(" ").toLowerCase().includes(q))
      .sort((a, b) => b.date - a.date);
  }, [messages, folder, query]);

  const open = messages.find((m) => m.id === openId);

  // Optimistic update: change the screen right away, then save on the server.
  const update = (id, patch) => {
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    updateMessage(id, patch).catch((err) => { handleError(err); refresh(); });
  };

  const openMessage = (m) => { setOpenId(m.id); if (!m.read) update(m.id, { read: true }); };
  const switchFolder = (id) => { setFolder(id); setOpenId(null); setSidebarOpen(false); };

  const deleteMessage = (m) => {
    if (m.folder === "trash") {
      setMessages((ms) => ms.filter((x) => x.id !== m.id));
      apiDelete(m.id).then(() => setToast(t("inbox.deletedForever"))).catch((err) => { handleError(err); refresh(); });
    } else {
      update(m.id, { folder: "trash" });
      setToast(t("inbox.movedToTrash"));
    }
    setOpenId(null);
  };

  // Undo send: the message waits a few seconds before it really goes out, with a "Undo" bar.
  const [pending, setPending] = useState(null);
  const pendingRef = useRef(null);
  const flushSend = useCallback(async (p) => {
    clearTimeout(p.timer);
    if (pendingRef.current === p) { pendingRef.current = null; setPending(null); }
    try {
      await sendMessage(p.msg);
      setToast(t("inbox.sent"));
      refresh();
    } catch (err) {
      if (err instanceof AuthError) return handleError(err);
      setDraft({ ...p.restore, error: errorText(err) });
    }
  }, [t, refresh, handleError, errorText]);
  const send = async (msg) => {
    const err = checkFiles(msg.files || []);
    if (err) throw err; // shown inside the compose window
    if (pendingRef.current) flushSend(pendingRef.current);
    const fwd = new Set(msg.forwardAttachments || []);
    const restore = { ...draft, signed: true, to: msg.to, subject: msg.subject, body: msg.body, files: msg.files || [],
      forwardAttachments: (draft?.forwardAttachments || []).filter((a) => fwd.has(a.id)) };
    const p = { msg, restore };
    p.timer = setTimeout(() => flushSend(p), UNDO_MS);
    pendingRef.current = p;
    setPending(p);
    setDraft(null);
  };
  const undoSend = () => {
    const p = pendingRef.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingRef.current = null;
    setPending(null);
    setDraft(p.restore);
  };
  // Leaving the page (or switching account) never loses a waiting message: it goes out right away.
  useEffect(() => {
    const onLeave = (e) => { if (pendingRef.current) { flushSend(pendingRef.current); e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [flushSend]);
  useEffect(() => () => { if (pendingRef.current) flushSend(pendingRef.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enableNotifications = async () => {
    if (!notificationsSupported) return;
    try { setPermission(await enablePush()); } catch { /* ignore */ }
  };

  // Signs out only this account; if other accounts are saved, the inbox switches to the next one.
  const logout = async () => {
    await unlinkPush();
    await logOut();
    endSession(email);
    if (!getSession()) navigate("/");
  };

  const folderLabel = t(`inbox.folders.${folder}`);

  return (
    <div className="flex h-dvh flex-col bg-slate-50">
      {/* Top bar */}
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-slate-200 bg-surface px-3 sm:gap-3 sm:px-5">
        <button onClick={() => setSidebarOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label={t("inbox.openFolders")}>
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex lg:w-56">
          <Link to="/" dir="ltr" className="flex items-center gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-200" aria-label={t("nav.home", { name: BRAND.name })} title={t("nav.home", { name: BRAND.name })}>
            <LogoMark size={36} />
            <span className="hidden font-display text-xl font-extrabold tracking-[-0.03em] text-slate-900 sm:block">{BRAND.short}</span>
          </Link>
        </div>
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-100 px-3 focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand-200">
          <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <input
            id="mail-search"
            dir="auto"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpenId(null); }}
            placeholder={t("inbox.search")}
            aria-label={t("inbox.search")}
            className="w-full min-w-0 bg-transparent py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
          />
        </label>
        <div className="flex items-center gap-1 sm:gap-2">
          {isAdmin && (
            <Link to="/admin" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100" title={t("inbox.adminPanel")} aria-label={t("inbox.adminPanel")}>
              <ShieldCheck className="h-4 w-4 text-brand-600" /> <span className="hidden md:inline">{t("inbox.adminPanel")}</span>
            </Link>
          )}
          {isStaff && (
            <Link to="/admin#support" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100" title={t("inbox.supportPanel")} aria-label={t("inbox.supportPanel")}>
              <Headset className="h-4 w-4 text-brand-600" /> <span className="hidden md:inline">{t("inbox.supportPanel")}</span>
            </Link>
          )}
          {skin.skin === "noya" && skin.nickname && (
            <Link to={isAdmin ? "/room" : "/inbox"} title={isAdmin ? t("room.title") : undefined} className="hidden items-center gap-1.5 rounded-full border-2 border-dashed border-brand-200 bg-brand-50 py-0.5 pe-3 ps-1 text-sm font-bold text-brand-700 hover:bg-brand-100 md:inline-flex">
              <Mochi size={26} /> {t("skin.hiName", { name: skin.nickname })}
            </Link>
          )}
          <Preferences compact className="hidden sm:flex" />
          <span dir="ltr" className="hidden max-w-[14rem] truncate text-sm font-medium text-slate-600 xl:block">{email}</span>
          <AccountMenu email={email} onLogout={logout} usage={isAdmin ? null : usage} displayName={profile?.displayName} tempAllowed={tempAllowed} onDiscord={() => setDiscordOpen(true)} />
        </div>
      </header>

      {autoReplyOn && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
          <Palmtree className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 font-medium">{t("inbox.autoReplyOn")}</span>
          <Link to="/settings#auto-reply" className="font-semibold underline-offset-2 hover:underline">{t("inbox.autoReplyEdit")}</Link>
          <button type="button" onClick={async () => {
            try { const ar = await getAutoReply(); await saveAutoReply({ ...ar, enabled: false }); setAutoReplyOn(false); setToast(t("inbox.autoReplyOff")); } catch (e) { setToast(errorText(e)); }
          }} className="rounded-lg bg-amber-200/70 px-2.5 py-1 font-semibold hover:bg-amber-200">{t("inbox.autoReplyTurnOff")}</button>
        </div>
      )}
      {discordOpen && <DiscordBonusDialog status={discord} email={email} onClose={() => setDiscordOpen(false)} />}
      {banner && <AnnouncementBanner text={banner.text} level={banner.level} onDismiss={dismissBanner} dismissLabel={t("inbox.dismiss")} />}

      <div className="flex min-h-0 flex-1">
        {/* Sidebar */}
        {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}
        <aside
          className={`fixed inset-y-0 start-0 z-40 flex w-64 flex-col overflow-y-auto bg-surface p-4 transition-transform lg:static lg:z-auto lg:w-60 lg:bg-transparent ${
            sidebarOpen ? "translate-x-0 shadow-xl" : "max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full"
          }`}
        >
          <button
            onClick={() => { setDraft({ mode: "new" }); setSidebarOpen(false); }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3.5 font-semibold text-white shadow-md shadow-brand-600/20 hover:bg-brand-500"
          >
            <PenSquare className="h-5 w-5" /> {t("inbox.compose")}
          </button>
          <nav className="mt-5 space-y-1">
            {Object.entries(FOLDER_ICONS).map(([id, Icon]) => (
              <button
                key={id}
                onClick={() => switchFolder(id)}
                aria-current={folder === id ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  folder === id ? "bg-brand-100 text-brand-800" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="flex-1 text-start">{t(`inbox.folders.${id}`)}</span>
                {id === "inbox" && unread > 0 && <span className="text-xs font-bold">{unread}</span>}
              </button>
            ))}
          </nav>

          <div className="mt-1 space-y-1">
          <Link to="/drive" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100">
            <HardDrive className="h-5 w-5" aria-hidden="true" />
            <span className="flex-1 text-start">{t("drive.title")}</span>
          </Link>
          <Link to="/calendar" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
            <span className="flex-1 text-start">{t("calendar.title")}</span>
          </Link>
          <Link to="/receipts" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100">
            <ReceiptText className="h-5 w-5" aria-hidden="true" />
            <span className="flex-1 text-start">{t("receipts.title")}</span>
          </Link>
          </div>

          <p className="mt-6 px-3 text-xs font-semibold uppercase tracking-wide text-slate-400">{t("gmail.connected")}</p>
          <button
            onClick={() => switchFolder("gmail")}
            aria-current={folder === "gmail" ? "page" : undefined}
            className={`mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              folder === "gmail" ? "bg-brand-100 text-brand-800" : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span className="grid h-5 w-5 place-items-center"><GoogleMark size={18} /></span>
            <span className="flex-1 text-start">{t("gmail.folder")}</span>
          </button>
          {nextEvent && (
            <Link to="/calendar" className="mt-3 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-surface p-3 hover:bg-slate-50">
              <span className="mt-1 h-8 w-1 shrink-0 rounded-full" style={{ background: EVENT_COLORS[nextEvent.color]?.bar }} />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-brand-700">{nextEventWhen}</span>
                <span className="block truncate text-sm font-semibold text-slate-800"><bdi>{nextEvent.title}</bdi></span>
              </span>
            </Link>
          )}

          <div className="mt-6 space-y-3">
            {permission === "default" && (
              <button onClick={enableNotifications} className="flex w-full items-start gap-2.5 rounded-xl border border-slate-200 bg-surface p-3 text-start hover:bg-slate-50">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                <span>
                  <span className="block text-sm font-semibold text-slate-800">{t("inbox.notifyOn")}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{t("inbox.notifyOnHint")}</span>
                </span>
              </button>
            )}
            {permission === "granted" && (
              <p className="flex items-center gap-2 px-1 text-xs font-medium text-emerald-700">
                <BellRing className="h-4 w-4" /> {t("inbox.notifyEnabled")}
              </p>
            )}
            {permission === "denied" && (
              <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-slate-500">
                <BellOff className="mt-0.5 h-4 w-4 shrink-0" /> {t("inbox.notifyBlocked")}
              </p>
            )}
            <p className="rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800">
              {t("inbox.freePlan", { price: <strong>{t("preview.free").split(",")[0]}</strong> })}
            </p>
            {DEMO_MODE && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
                <strong>{t("inbox.demoTitle")}</strong> {t("inbox.demoText")}
              </p>
            )}
          </div>
          <Preferences className="mt-auto pt-6 sm:hidden" />
        </aside>

        {folder === "gmail" ? (
          <GmailView
            query={query}
            onToast={setToast}
            onReply={(g) => setDraft({
              mode: "reply",
              to: g.from.email,
              subject: /^re:/i.test(g.subject) ? g.subject : `Re: ${g.subject}`,
              body: `\n\n${t("compose.quoteHeader", { date: longDate(g.date), name: g.from.name, email: g.from.email })}\n${g.body.split("\n").map((l) => `> ${l}`).join("\n")}`,
            })}
          />
        ) : (<>
        {/* List */}
        <section className={`min-w-0 flex-1 overflow-y-auto border-slate-200 bg-surface lg:max-w-md lg:border-e ${open ? "hidden lg:block" : ""}`}>
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-surface/95 px-5 py-3 backdrop-blur">
            <h1 dir="auto" className="truncate text-lg font-bold text-slate-900">{query ? t("inbox.resultsFor", { q: query }) : folderLabel}</h1>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs text-slate-500">{visible.length === 1 ? t("inbox.countOne") : t("inbox.countMany", { n: visible.length })}</span>
              <button onClick={() => refresh(true)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label={t("inbox.checkNew")} title={t("inbox.checkNew")}>
                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>
          {loadError && (
            <p role="alert" className="mx-5 mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{loadError}</p>
          )}
          {loading ? (
            <div className="grid place-items-center py-20 text-slate-400">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
          ) : visible.length === 0 ? (
            <div className="px-6 py-20 text-center">
              <InboxIcon className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 font-semibold text-slate-700">{query ? t("inbox.emptySearch") : t("inbox.emptyFolder", { folder: folderLabel })}</p>
              {folder === "sent" && !query && <p className="mt-1 text-sm text-slate-500">{t("inbox.sentHint")}</p>}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map((m) => {
                const who = m.folder === "sent" ? t("inbox.toPrefix", { to: m.to }) : m.from.name || m.from.email;
                return (
                  <li key={m.id} className="relative">
                    <button
                      type="button"
                      onClick={() => openMessage(m)}
                      className={`flex w-full gap-3 py-4 ps-5 pe-12 text-start transition hover:bg-slate-50 focus:outline-none focus-visible:bg-brand-50 ${
                        openId === m.id ? "bg-brand-50" : !m.read ? "bg-brand-50/40" : ""
                      }`}
                    >
                      {m.folder === "sent"
                        ? <SenderAvatar name={m.to} email={m.to.split(/[,;\s]+/)[0]} />
                        : <SenderAvatar name={m.from.name || m.from.email} email={m.from.email} />}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span dir="auto" className={`truncate text-sm ${m.read ? "font-medium text-slate-700" : "font-bold text-slate-900"}`}>{who}</span>
                          <span className={`shrink-0 text-xs ${m.read ? "text-slate-500" : "font-semibold text-brand-700"}`}>{shortDate(m.date)}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span dir="auto" className={`truncate text-sm ${m.read ? "text-slate-700" : "font-semibold text-slate-900"}`}>{m.subject}</span>
                          {m.attachments?.length > 0 && <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label={t("inbox.hasAttachments")} />}
                          {m.folder !== "sent" && TEMP_TO.test(m.to || "") && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700"><Hourglass className="h-3 w-3" aria-hidden="true" />{t("temp.chip")}</span>}
                        </span>
                        <span dir="auto" className="block truncate text-sm text-slate-500">{m.body.replace(/\n+/g, " ")}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => update(m.id, { starred: !m.starred })}
                      className="absolute end-4 top-4 rounded p-1 text-slate-300 hover:text-amber-400"
                      aria-label={m.starred ? t("inbox.unstar") : t("inbox.star")}
                      aria-pressed={m.starred}
                    >
                      <Star className={`h-4 w-4 ${m.starred ? "fill-amber-400 text-amber-400" : ""}`} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Reading pane */}
        <section className={`min-w-0 flex-1 overflow-y-auto bg-surface ${open ? "block" : "hidden lg:block"}`}>
          {open ? (
            <article className="mx-auto max-w-3xl px-5 py-6 sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button onClick={() => setOpenId(null)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 lg:hidden">
                  <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("inbox.back")}
                </button>
                <div className="ms-auto flex gap-1">
                  <button onClick={() => update(open.id, { starred: !open.starred })} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={open.starred ? t("inbox.unstar") : t("inbox.star")} aria-pressed={open.starred}>
                    <Star className={`h-5 w-5 ${open.starred ? "fill-amber-400 text-amber-400" : ""}`} />
                  </button>
                  <button onClick={() => deleteMessage(open)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-rose-600" aria-label={t("inbox.delete")} title={t("inbox.delete")}>
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <h2 dir="auto" className="mt-4 text-2xl font-bold tracking-tight text-slate-900">{open.subject}</h2>
              <div className="mt-5 flex items-center gap-3">
                <SenderAvatar name={open.from.name || open.from.email} email={open.from.email} size={44} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">
                    <bdi>{open.from.name}</bdi> <bdi dir="ltr" className="font-normal text-slate-500">&lt;{open.from.email}&gt;</bdi>
                  </p>
                  <p className="truncate text-sm text-slate-500">
                    {t("inbox.toLine", { to: open.to === email ? t("inbox.me") : <bdi dir="ltr">{open.to}</bdi> })} · {longDate(open.date)}
                  </p>
                  {open.folder !== "sent" && TEMP_TO.test(open.to || "") && (
                    <p className="mt-1 inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2 py-1 text-xs text-violet-800"><Hourglass className="h-3.5 w-3.5" aria-hidden="true" />{t("temp.receivedNote")}</p>
                  )}
                </div>
              </div>
              {open.card?.kind !== "monthly_summary" && <ThreadSummary key={open.id} message={open} messages={messages} />}
              {open.card?.kind === "monthly_summary" ? <SummaryCard data={open.card.data} />
                : <div dir="auto" className="mt-6 whitespace-pre-wrap break-words leading-relaxed text-slate-800 [unicode-bidi:plaintext]"><LinkifiedText text={open.body} /></div>}
              {open.folder !== "sent" && <InviteCard message={open} onToast={setToast} />}
              <AttachmentList attachments={open.attachments} onError={setToast} onSaved={setToast} />

              <div className="mt-8 flex flex-wrap gap-2 border-t border-slate-200 pt-5">
                {[
                  { kind: "reply", icon: Reply, label: t("inbox.reply") },
                  { kind: "replyAll", icon: ReplyAll, label: t("inbox.replyAll") },
                  { kind: "forward", icon: Forward, label: t("inbox.forward") },
                ].map(({ kind, icon: Icon, label }) => (
                  <button
                    key={kind}
                    onClick={() => setDraft(buildDraft(kind, open, email, t, longDate))}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Icon className="h-4 w-4 rtl:-scale-x-100" /> {label}
                  </button>
                ))}
              </div>
            </article>
          ) : (
            <div className="grid h-full place-items-center px-6 text-center">
              <div>
                <Mail className="mx-auto h-12 w-12 text-slate-300" />
                <p className="mt-3 font-semibold text-slate-700">{t("inbox.select")}</p>
                <p className="mt-1 text-sm text-slate-500">{t("inbox.signedInAs", { email: <bdi dir="ltr">{email}</bdi> })}</p>
              </div>
            </div>
          )}
        </section>
        </>)}
      </div>

      {draft && <Compose key={JSON.stringify([draft.mode, draft.subject])} from={email} initial={withSignature(draft, profile?.signature)} onClose={() => setDraft(null)} onSend={send} />}

      {pending && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 overflow-hidden rounded-xl bg-ink py-2 ps-5 pe-2 text-sm font-medium text-white shadow-lg">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          <span>{t("inbox.sending")}</span>
          <button onClick={undoSend} className="rounded-lg px-3 py-1.5 font-bold text-sky-300 hover:bg-white/10">{t("inbox.undo")}</button>
          <button onClick={() => flushSend(pending)} className="rounded-lg px-3 py-1.5 text-white/70 hover:bg-white/10">{t("inbox.sendNow")}</button>
          <span key={pending.timer} className="absolute bottom-0 start-0 h-0.5 w-full origin-left bg-sky-400 rtl:origin-right" style={{ animation: `undo-bar ${UNDO_MS}ms linear forwards` }} />
        </div>
      )}
      {toast && !pending && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
