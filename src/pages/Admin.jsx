import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  Download,
  Activity,
  Compass,
  ArrowUpRight,
  AtSign,
  Ban,
  Bell,
  Sparkles,
  Palette,
  ExternalLink,
  ImagePlus,
  ArrowLeft,
  Archive,
  File as FileIcon,
  FileText,
  Film,
  Image as ImageIcon,
  Link2Off,
  Music,
  Check,
  Copy,
  Eye,
  Flag,
  Headset,
  Hourglass,
  RotateCcw,
  HardDrive,
  KeyRound,
  Link2,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogOut,
  Mail,
  Mails,
  Megaphone,
  Menu,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wand2,
  X,
} from "lucide-react";
import { BRAND, DEMO_MODE } from "../config.js";
import LogoMark from "../components/LogoMark.jsx";
import Preferences from "../components/Preferences.jsx";
import { AnnouncementBanner, Button, Modal, Toggle } from "../components/ui.jsx";
import { getSession } from "../lib/session.js";
import { getMe, removeSkinBackground, removeSkinSticker, saveSkin, uploadSkinBackground, uploadSkinSticker } from "../lib/api.js";
import { applySkin, skinImage, useSkin } from "../lib/skin.js";
import { Mochi } from "../components/SkinDecor.jsx";
import { adminApi } from "../lib/adminApi.js";
import { useErrorText, useI18n } from "../lib/i18n.jsx";
import { formatBytes } from "../lib/validation.js";
import SupportTab from "./AdminSupport.jsx";
import AdvisorTab from "./AdminAdvisor.jsx";

const DAY = 24 * 3600 * 1000;
const STAFF_TABS = ["support", "reports"];
const TABS = [
  { id: "overview", icon: LayoutDashboard },
  { id: "advisor", icon: Compass },
  { id: "users", icon: Users },
  { id: "drive", icon: HardDrive },
  { id: "broadcast", icon: Megaphone },
  { id: "support", icon: LifeBuoy },
  { id: "reports", icon: Flag },
  { id: "settings", icon: Settings },
  { id: "look", icon: Palette },
];

/* ---------- My look (only for the admin who sets it) ---------- */

const LOOKS = [
  { id: "default", swatch: ["#2547ea", "#eef4ff", "#ffffff"] },
  { id: "noya", swatch: ["#db2f74", "#ffc6db", "#fff0f6"] },
];

function LookTab({ toast }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const skin = useSkin();
  const [nickname, setNickname] = useState(skin.nickname || "");
  const [busy, setBusy] = useState("");
  const file = useRef(null);
  const stickerFile = useRef(null);
  useEffect(() => { setNickname(skin.nickname || ""); }, [skin.nickname]);
  const run = async (what, fn, done) => {
    setBusy(what);
    try { applySkin(await fn()); if (done) toast(done); } catch (e) { toast(errorText(e)); }
    setBusy("");
  };
  const pick = (id) => run(id, () => saveSkin({ skin: id, ...(id === "noya" && !skin.nickname && !nickname ? { nickname: t("admin.look.defaultName") } : {}) }), t("admin.look.saved"));
  const onFile = (kind) => (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!/^image\//.test(f.type)) { toast(t("admin.look.notImage")); return; }
    const max = kind === "bg" ? 8 : 2;
    if (f.size > max * 1024 * 1024) { toast(t("admin.look.tooBig", { mb: max })); return; }
    const up = kind === "bg" ? uploadSkinBackground : uploadSkinSticker;
    run(kind, async () => { const s = await up(f); return s.skin === "noya" ? s : saveSkin({ skin: "noya" }); }, t(kind === "bg" ? "admin.look.bgSaved" : "admin.look.stickerSaved"));
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t("admin.look.title")}</h1>
        <p className="mt-1 text-slate-600">{t("admin.look.intro")}</p>
      </div>

      <Link to="/room" className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-gradient-to-l from-brand-50 to-surface p-5 transition hover:shadow-md">
        <span className="transition group-hover:-rotate-6">{skin.sticker ? <img src={skinImage(skin.sticker)} alt="" className="h-14 w-14 object-contain" /> : <Mochi size={56} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-extrabold text-slate-900">{t("admin.look.roomTitle")}</span>
          <span className="block text-sm text-slate-600">{t("admin.look.roomHint")}</span>
        </span>
        <span className="rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white">{t("admin.look.roomOpen")}</span>
      </Link>

      <section className="adm-glass rounded-3xl p-5">
        <h2 className="font-bold text-slate-900">{t("admin.look.pickTitle")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {LOOKS.map((l) => {
            const on = (skin.skin || "default") === l.id;
            return (
              <button key={l.id} type="button" onClick={() => !on && pick(l.id)} disabled={!!busy} aria-pressed={on}
                className={`relative flex items-center gap-4 rounded-2xl border-2 p-4 text-start transition ${on ? "border-brand-600 bg-brand-50" : "border-slate-200 hover:border-slate-300"}`}>
                <span className="flex shrink-0 -space-x-2 rtl:space-x-reverse">
                  {l.swatch.map((c) => <span key={c} className="h-9 w-9 rounded-full border-2 border-white shadow" style={{ background: c }} />)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-slate-900">{t(`admin.look.${l.id}`)}</span>
                  <span className="block text-sm text-slate-500">{t(`admin.look.${l.id}Hint`)}</span>
                </span>
                {l.id === "noya" && <Mochi size={48} />}
                {on && <span className="absolute -top-2 end-3 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">{t("admin.look.active")}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="adm-glass rounded-3xl p-5">
        <h2 className="font-bold text-slate-900">{t("admin.look.nameTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("admin.look.nameHint")}</p>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run("name", () => saveSkin({ nickname }), t("admin.look.saved")); }}>
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={30} placeholder={t("admin.look.defaultName")} aria-label={t("admin.look.nameTitle")}
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
          <Button type="submit" disabled={!!busy}>{t("admin.look.saveName")}</Button>
        </form>
      </section>

      <section className="adm-glass rounded-3xl p-5">
        <h2 className="font-bold text-slate-900">{t("admin.look.bgTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("admin.look.bgHint")}</p>
        <div className="mt-4 grid aspect-[16/7] place-items-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 bg-cover bg-center"
          style={skin.background ? { backgroundImage: `url("${skinImage(skin.background)}")` } : undefined}>
          {!skin.background && <span className="flex flex-col items-center gap-1 text-sm text-slate-500"><ImagePlus className="h-7 w-7" aria-hidden="true" />{t("admin.look.noBg")}</span>}
        </div>
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={onFile("bg")} />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => file.current?.click()} disabled={!!busy}>{busy === "bg" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{t(skin.background ? "admin.look.changeBg" : "admin.look.addBg")}</Button>
          {skin.background && <Button variant="ghost" disabled={!!busy} onClick={() => run("rmbg", () => removeSkinBackground(), t("admin.look.bgRemoved"))}>{t("admin.look.removeBg")}</Button>}
        </div>
      </section>

      <section className="adm-glass rounded-3xl p-5">
        <h2 className="font-bold text-slate-900">{t("admin.look.stickerTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("admin.look.stickerHint")}</p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <span className="grid h-24 w-24 place-items-center rounded-2xl bg-brand-50">
            {skin.sticker ? <img src={skinImage(skin.sticker)} alt="" className="h-20 w-20 object-contain" /> : <Mochi size={72} />}
          </span>
          <div className="flex flex-wrap gap-2">
            <input ref={stickerFile} type="file" accept="image/png,image/webp,image/gif,image/jpeg" className="hidden" onChange={onFile("sticker")} />
            <Button onClick={() => stickerFile.current?.click()} disabled={!!busy}>{busy === "sticker" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{t(skin.sticker ? "admin.look.changeSticker" : "admin.look.addSticker")}</Button>
            {skin.sticker && <Button variant="ghost" disabled={!!busy} onClick={() => run("rmst", () => removeSkinSticker(), t("admin.look.stickerRemoved"))}>{t("admin.look.removeSticker")}</Button>}
          </div>
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 adm-glass rounded-3xl p-5">
        <div>
          <h2 className="font-bold text-slate-900">{t("admin.look.resetTitle")}</h2>
          <p className="mt-1 text-sm text-slate-500">{t("admin.look.resetHint")}</p>
        </div>
        <Button variant="ghost" disabled={!!busy || (skin.skin || "default") === "default"} onClick={() => pick("default")}><RotateCcw className="h-4 w-4" />{t("admin.look.reset")}</Button>
      </section>
      <p className="text-xs text-slate-500">{t("admin.look.onlyYou")}</p>
    </div>
  );
}

/* ---------- small helpers ---------- */

function useFormatters() {
  const { locale } = useI18n();
  return useMemo(() => {
    const num = new Intl.NumberFormat(locale);
    const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    return {
      num: (n) => num.format(n),
      date: (ts) => new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }),
      dateTime: (ts) => new Date(ts).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
      dayLabel: (ts) => new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "numeric" }),
      relative: (ts) => {
        const diff = ts - Date.now();
        const abs = Math.abs(diff);
        if (abs < 3600 * 1000) return rel.format(Math.round(diff / 60000), "minute");
        if (abs < DAY) return rel.format(Math.round(diff / 3600000), "hour");
        if (abs < 30 * DAY) return rel.format(Math.round(diff / DAY), "day");
        return new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
      },
    };
  }, [locale]);
}

function randomPassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%&*?"];
  const all = sets.join("");
  const pick = (s) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  const chars = [...sets.map(pick), ...Array.from({ length: 8 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function Card({ children, className = "" }) {
  return <section className={`adm-glass rounded-3xl ${className}`}>{children}</section>;
}

function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-extrabold tracking-[-0.02em] text-slate-900 sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

function Spinner() {
  return <div className="grid place-items-center py-24 text-slate-400"><Loader2 className="h-7 w-7 animate-spin" /></div>;
}

/* ---------- Overview ---------- */

/** Smooth path through points (cubic, horizontal tangents). */
function smoothPath(pts) {
  return pts.reduce((d, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = pts[i - 1];
    const cx = (px + x) / 2;
    return `${d} C${cx},${py} ${cx},${y} ${x},${y}`;
  }, "");
}

function Sparkline({ data }) {
  const w = 120, h = 46, pad = 3;
  const max = Math.max(1, ...data), min = Math.min(...data);
  const pts = data.map((v, i) => [pad + (i * (w - 2 * pad)) / Math.max(1, data.length - 1), h - pad - ((v - min) / ((max - min) || 1)) * (h - 2 * pad)]);
  const line = smoothPath(pts);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-12 w-28 overflow-visible text-[var(--color-chart)]" aria-hidden="true">
      <defs><linearGradient id="adm-spark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".35" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${w - pad},${h} L${pad},${h} Z`} fill="url(#adm-spark)" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function MiniBars({ data }) {
  const max = Math.max(1, ...data);
  return (
    <div className="flex h-12 w-28 items-end gap-1.5" aria-hidden="true">
      {data.map((v, i) => (
        <span key={i} className="flex-1 rounded-full" style={{ height: `${Math.max(8, (v / max) * 100)}%`, background: "var(--color-chart)", opacity: 0.35 + (0.65 * i) / Math.max(1, data.length - 1) }} />
      ))}
    </div>
  );
}

function Ring({ pct }) {
  const r = 20, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 50 50" className="h-14 w-14 -rotate-90 text-[var(--color-chart)]" aria-hidden="true">
      <circle cx="25" cy="25" r={r} fill="none" stroke="currentColor" strokeOpacity=".14" strokeWidth="6" />
      <circle cx="25" cy="25" r={r} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} />
    </svg>
  );
}

function KpiCard({ icon: Icon, label, value, chart, note }) {
  return (
    <Card className="adm-lift p-5">
      <p className="flex items-center gap-2.5 text-sm font-semibold text-slate-600">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon className="h-4 w-4" aria-hidden="true" /></span>
        {label}
      </p>
      <div className="mt-4 mb-2 flex items-end justify-between gap-3">
        <p className="text-4xl font-bold tabular-nums tracking-tight text-slate-900"><bdi dir="ltr">{value}</bdi></p>
        <div dir="ltr">{chart}</div>
      </div>
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">{note}</p>
    </Card>
  );
}

function Growth({ pct }) {
  if (pct === null) return null;
  const up = pct >= 0;
  return (
    <b className={`inline-flex items-center gap-0.5 font-bold ${up ? "text-emerald-600" : "text-rose-600"}`}>
      <ArrowUpRight className={`h-3.5 w-3.5 ${up ? "" : "rotate-90"}`} aria-hidden="true" /><bdi dir="ltr">{up ? "+" : ""}{pct}%</bdi>
    </b>
  );
}

function SignupChart({ data }) {
  const { t } = useI18n();
  const f = useFormatters();
  const [hover, setHover] = useState(null);
  const max = Math.max(4, ...data.map((d) => d.count));
  const top = Math.ceil(max / 4) * 4;
  const total = data.reduce((n, d) => n + d.count, 0);
  const n = data.length;
  const x = (i) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const y = (v) => 100 - (v / top) * 92;
  const pts = data.map((d, i) => [x(i), y(d.count)]);
  const line = smoothPath(pts);

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">{t("admin.overview.chartTitle")}</h2>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold tabular-nums text-slate-600">{t("admin.overview.chartTotal", { n: f.num(total) })}</span>
      </div>
      <div className="relative mt-6 h-56 ps-8 pb-7" dir="ltr">
        {[0, 0.5, 1].map((p) => (
          <div key={p} className="absolute inset-x-0 flex items-center gap-2" style={{ top: `calc((100% - 1.75rem) * ${(100 - p * 92) / 100})`, transform: "translateY(-50%)" }}>
            <span className="w-6 text-end text-[11px] tabular-nums text-slate-500">{f.num(Math.round(top * p))}</span>
            <span className="h-px flex-1 border-t border-dashed border-slate-200" />
          </div>
        ))}
        <div className="relative h-full">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible text-[var(--color-chart)]" aria-hidden="true">
            <defs><linearGradient id="adm-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8b6cf6" stopOpacity=".35" /><stop offset="1" stopColor="#8b6cf6" stopOpacity="0" /></linearGradient></defs>
            <path d={`${line} L100,100 L0,100 Z`} fill="url(#adm-area)" />
            <path d={line} fill="none" stroke="currentColor" strokeWidth="2.4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          {data.map((d, i) => (
            <div key={d.day} className="absolute top-0 bottom-0 -translate-x-1/2" style={{ left: `${x(i)}%`, width: `${100 / n}%` }}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <span className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-[var(--color-chart)] bg-surface transition-all ${hover === i || i === n - 1 ? "h-3.5 w-3.5" : i % 2 ? "h-2.5 w-2.5" : "h-0 w-0 border-0"}`} style={{ top: `${y(d.count)}%` }} />
              {hover === i && (
                <div className={`pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap rounded-xl bg-ink px-2.5 py-1.5 text-center text-xs text-white shadow-lg ${i > n - 3 ? "end-1/2" : i < 2 ? "start-1/2" : "left-1/2 -translate-x-1/2"}`} style={{ top: `calc(${y(d.count)}% - 10px)` }}>
                  <span className="block font-semibold tabular-nums">{t("admin.overview.chartTooltip", { n: f.num(d.count) })}</span>
                  <span className="block text-white/70">{f.date(d.day)}</span>
                </div>
              )}
              <span className={`absolute -bottom-6 left-1/2 -translate-x-1/2 text-[11px] tabular-nums text-slate-500 ${i % 2 ? "hidden" : i % 4 ? "max-sm:hidden" : ""}`}>{f.dayLabel(d.day)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>{t("admin.overview.chartTitle")}</caption>
          <thead><tr><th>{t("admin.overview.day")}</th><th>{t("admin.overview.count")}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.day}><td>{f.date(d.day)}</td><td>{d.count}</td></tr>)}</tbody>
        </table>
      </div>
    </Card>
  );
}

function DriveGauge({ stats }) {
  const { t } = useI18n();
  const cap = stats.driveCapacity || 0;
  const pct = cap ? Math.min(100, Math.round((stats.driveUsed / cap) * 100)) : 0;
  const ticks = 46, cx = 130, cy = 124, r1 = 80, r2 = 102;
  return (
    <Card className="flex flex-col p-5 sm:p-6">
      <h2 className="text-base font-bold text-slate-900">{t("admin.v2.drive")}</h2>
      <div className="relative mx-auto mt-2 h-52 w-full max-w-64" dir="ltr">
        <svg viewBox="0 0 260 220" className="h-full w-full text-[var(--color-chart)]" aria-hidden="true">
          {Array.from({ length: ticks }, (_, i) => {
            const p = i / (ticks - 1), a = ((-225 + p * 270) * Math.PI) / 180, on = p * 100 <= pct && pct > 0;
            const ri = on ? r1 - 2 : r1 + 6;
            return <line key={i} x1={cx + ri * Math.cos(a)} y1={cy + ri * Math.sin(a)} x2={cx + r2 * Math.cos(a)} y2={cy + r2 * Math.sin(a)}
              stroke="currentColor" strokeOpacity={on ? 0.5 + (0.5 * p * 100) / Math.max(1, pct) : 0.12} strokeWidth={on ? 5 : 4} strokeLinecap="round" />;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-6">
          <p className="text-5xl font-bold tabular-nums tracking-tight text-slate-900">{pct}%</p>
          <p className="mt-1 text-xs text-slate-500">{t("admin.v2.driveOf", { used: <bdi dir="ltr">{formatBytes(stats.driveUsed || 0)}</bdi>, cap: <bdi dir="ltr">{formatBytes(cap)}</bdi> })}</p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
        <span>{t("admin.v2.attachments")} <b className="font-bold text-slate-900"><bdi dir="ltr">{formatBytes(stats.storageBytes || 0)}</bdi></b></span>
        <span>{t("admin.v2.storageOn")} <b className="font-bold text-slate-900">{stats.driveBackend === "r2" ? "Cloudflare R2" : "Cloudflare KV"}</b></span>
      </div>
    </Card>
  );
}

function MonitorTile({ icon: Icon, label, value, extra, tone, bar }) {
  return (
    <div className="rounded-2xl bg-white/6 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-xs text-white/60"><Icon className="h-3.5 w-3.5" style={{ color: tone }} aria-hidden="true" />{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight" style={{ color: tone }}><bdi dir="ltr">{value}{extra && <small className="text-sm font-semibold text-white/45"> / {extra}</small>}</bdi></p>
      {bar !== undefined && <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><i className="block h-full rounded-full" style={{ width: `${bar}%`, background: tone }} /></div>}
    </div>
  );
}

function LiveMonitor({ stats, ai, go, updated }) {
  const { t, locale } = useI18n();
  const f = useFormatters();
  const outPct = stats.outboundLimit ? Math.min(100, Math.round((stats.outboundToday / stats.outboundLimit) * 100)) : 0;
  return (
    <section className="adm-monitor rounded-[26px] p-5 text-white">
      <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#ff8aa3]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff4f78]" />{t("admin.v2.live")}</p>
      <div className="mt-1.5 mb-4 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t("admin.v2.monitor")}</h2>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${stats.signupsOpen ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"}`}>
          {stats.signupsOpen ? t("admin.overview.signupsOpen") : t("admin.overview.signupsClosed")}
        </span>
      </div>
      <div className="mb-3 flex items-center gap-3 rounded-2xl bg-white/6 px-3 py-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-white/12"><AtSign className="h-4 w-4" aria-hidden="true" /></span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold" dir="ltr">api.{BRAND.domain}</p>
          <p className="truncate text-[11px] text-white/55" dir="ltr">Cloudflare Worker · D1 · {stats.driveBackend === "r2" ? "R2" : "KV"}</p>
        </div>
        <span className="ms-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />{t("admin.v2.serverOk")}</span>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <MonitorTile icon={Mail} label={t("admin.v2.inToday")} value={f.num(stats.receivedToday)} tone="#3ee0b0" />
        <MonitorTile icon={Send} label={t("admin.v2.outToday")} value={f.num(stats.outboundToday || 0)} extra={f.num(stats.outboundLimit || 0)} tone="#5fb4ff" bar={outPct} />
        <MonitorTile icon={LifeBuoy} label={t("admin.v2.openChats")} value={f.num(stats.supportOpen || 0)} tone="#c2b3ff" />
        <MonitorTile icon={Flag} label={t("admin.v2.openReports")} value={f.num(stats.openReports || 0)} tone="#f6b544" />
      </div>
      <div className="mt-3 mb-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-white/55">
        <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" />{ai ? t("admin.v2.aiOn") : t("admin.v2.aiOff")}</span>
        <span>{t("admin.v2.totalMail", { n: f.num(stats.messages || 0) })}{updated ? ` · ${t("admin.v2.updated", { time: new Date(updated).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) })}` : ""}</span>
      </div>
      <button type="button" onClick={() => go("broadcast")}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm font-semibold transition hover:bg-white/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
        <Megaphone className="h-4 w-4" aria-hidden="true" /> {t("admin.v2.sendAll")}
      </button>
    </section>
  );
}

const QUEUE_AVATAR = ["bg-orange-100 text-orange-700", "bg-brand-50 text-brand-700", "bg-emerald-50 text-emerald-700", "bg-violet-50 text-violet-700"];

function SupportQueue({ threads, go }) {
  const { t } = useI18n();
  const waiting = threads.filter((th) => th.unread > 0 || th.escalated).length;
  const chip = (th) => th.escalated ? ["bg-amber-50 text-amber-800", t("admin.v2.handed")]
    : th.lastFrom === "ai" ? ["bg-violet-50 text-violet-700", t("admin.v2.aiHandled")]
      : th.unread > 0 ? ["bg-slate-100 text-slate-700", t("admin.v2.waiting")] : ["bg-emerald-50 text-emerald-700", t("admin.v2.open")];
  return (
    <Card className="p-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold text-slate-900">{t("admin.v2.queue")}</h2>
          {waiting > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11.5px] font-semibold text-amber-800">{t("admin.v2.waitingN", { n: waiting })}</span>}
        </div>
        <button type="button" onClick={() => go("support")} className="rounded-lg px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50">{t("admin.v2.viewAll")}</button>
      </div>
      {threads.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">{t("admin.v2.noChats")}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {threads.slice(0, 4).map((th, i) => {
            const [tone, label] = chip(th);
            const who = th.name || th.email || t("admin.support.guest");
            return (
              <li key={th.id}>
                <button type="button" onClick={() => go("support")} className="flex w-full items-center gap-3 rounded-xl py-2.5 text-start hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold ${QUEUE_AVATAR[i % 4]}`}>{th.name || th.email ? who[0].toUpperCase() : <Users className="h-4 w-4" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-900"><bdi>{who}</bdi></span>
                    <span dir="auto" className="block truncate text-xs text-slate-500">{th.lastPreview}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone}`}>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Overview({ go, name }) {
  const { t } = useI18n();
  const f = useFormatters();
  const errorText = useErrorText();
  const [stats, setStats] = useState(null);
  const [support, setSupport] = useState({ threads: [], ai: false });
  const [updated, setUpdated] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = (first) => {
      adminApi.stats().then((s) => { setStats(s); setUpdated(Date.now()); }).catch((e) => { if (first) setError(errorText(e)); });
      adminApi.support("open").then((s) => setSupport({ threads: s.threads || [], ai: !!(s.ai && s.aiReady) })).catch(() => {});
    };
    load(true);
    const timer = setInterval(() => { if (!document.hidden) load(false); }, 30_000);
    return () => clearInterval(timer);
  }, [errorText]);

  if (error) return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>;
  if (!stats) return <Spinner />;

  const daily = stats.signups.map((d) => d.count);
  const last7 = daily.slice(-7);
  const sum = (a) => a.reduce((n, v) => n + v, 0);
  // The card shows the total number of users, so the % is how much that total grew in 7 days
  // (not this week's sign-ups vs last week's, which jumps to +1000% after one busy day).
  const weekAgo = stats.users - sum(last7);
  const growth = weekAgo > 0 ? Math.round(((stats.users - weekAgo) / weekAgo) * 100) : null;
  const activePct = stats.users ? Math.round((stats.activeWeek / stats.users) * 100) : 0;
  const hour = new Date().getHours();
  const greet = t(hour < 5 ? "admin.v2.greetNight" : hour < 12 ? "admin.v2.greetMorning" : hour < 17 ? "admin.v2.greetNoon" : hour < 22 ? "admin.v2.greetEvening" : "admin.v2.greetNight");
  const waiting = stats.supportUnread || 0;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="min-w-0 space-y-5">
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <span className="adm-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-slate-800">
              <span className={`h-2 w-2 rounded-full ${waiting ? "bg-[var(--color-chart)]" : "bg-emerald-500"}`} />
              {waiting ? t("admin.v2.statusWaiting", { n: f.num(waiting) }) : t("admin.v2.statusCalm")}
            </span>
            <span className="text-slate-500 max-sm:hidden">{t("admin.v2.todayLine", { greet, name: BRAND.short })}</span>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h1 className="text-5xl font-extrabold leading-[0.98] tracking-[-0.025em] text-slate-900 sm:text-6xl">
              {t("admin.v2.welcome")}
              <span className="adm-serif block pb-1 text-[1.08em] leading-[1.08]">{name}</span>
            </h1>
            <div className="flex flex-wrap gap-2.5">
              <button type="button" onClick={() => go("advisor")} className="inline-flex items-center gap-2 rounded-full bg-[var(--color-chart)] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-10px_var(--color-chart)] hover:opacity-90"><Compass className="h-4 w-4" aria-hidden="true" />{t("admin.v2.askAdvisor")}</button>
              <button type="button" onClick={() => go("broadcast")} className="adm-glass inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-slate-800 hover:text-brand-700"><Megaphone className="h-4 w-4" aria-hidden="true" />{t("admin.v2.broadcast")}</button>
              <button type="button" onClick={() => go("settings")} className="adm-glass inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-slate-800 hover:text-brand-700"><Settings className="h-4 w-4" aria-hidden="true" />{t("admin.v2.settings")}</button>
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <KpiCard icon={Users} label={t("admin.v2.kUsers")} value={f.num(stats.users)} chart={<Sparkline data={daily} />}
            note={<><Growth pct={growth} /> {growth !== null && t("admin.v2.vsLastWeek")}{growth === null && t("admin.v2.newToday", { n: f.num(stats.newToday) })}</>} />
          <KpiCard icon={UserPlus} label={t("admin.v2.kNewWeek")} value={f.num(stats.newWeek)} chart={<MiniBars data={last7} />}
            note={t("admin.v2.newToday", { n: f.num(stats.newToday) })} />
          <KpiCard icon={Activity} label={t("admin.v2.kActive")} value={f.num(stats.activeWeek)} chart={<Ring pct={activePct} />}
            note={<><b className="font-bold text-slate-800">{activePct}%</b> {t("admin.v2.ofAll")}</>} />
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <SignupChart data={stats.signups} />
          <DriveGauge stats={stats} />
        </div>
      </div>

      <aside className="min-w-0 space-y-5">
        <LiveMonitor stats={stats} ai={support.ai} go={go} updated={updated} />
        <SupportQueue threads={support.threads} go={go} />
      </aside>
    </div>
  );
}

/* ---------- Users ---------- */

/** One "Actions" button per user: a menu with every option and a short line on what it does. */
function DiscordMark({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.6 19.6 0 0 0-4.9 1.4C.6 9 0 13.6.3 18.1a19.8 19.8 0 0 0 6 3l1.3-2a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 11.8 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.7 19.7 0 0 0 6-3c.4-5.2-.7-9.8-3.4-13.7ZM8.5 15.4c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z" />
    </svg>
  );
}

function RolePills({ user }) {
  const { t } = useI18n();
  if (user.admin || (!user.staff && !user.tempAccess)) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {user.staff && <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700"><Headset className="h-3 w-3" /> {t("admin.users.staffPill")}</span>}
      {user.tempAccess && <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700"><Hourglass className="h-3 w-3" /> {t("admin.users.tempPill")}</span>}
    </span>
  );
}

function StatusPill({ user }) {
  const { t } = useI18n();
  if (user.admin) return <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700"><ShieldCheck className="h-3.5 w-3.5" /> {t("admin.users.admin")}</span>;
  if (user.banned) return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"><Ban className="h-3.5 w-3.5" /> {t("admin.ban.pill")}</span>;
  if (user.suspended) return <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700"><span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> {t("admin.users.suspended")}</span>;
  // Real activity, not just "the account exists": last sign-in or last request from any device.
  const last = user.lastActiveAt || user.lastLoginAt || 0;
  const age = Date.now() - last;
  const [tone, dot, label] = !last ? ["bg-slate-100 text-slate-600", "bg-slate-400", t("admin.users.neverActive")]
    : age < 20 * 60 * 1000 ? ["bg-emerald-50 text-emerald-700", "bg-emerald-500 animate-pulse", t("admin.users.onlineNow")]
      : age < 7 * DAY ? ["bg-sky-50 text-sky-700", "bg-sky-500", t("admin.users.activeWeek")]
        : ["bg-slate-100 text-slate-600", "bg-slate-400", t("admin.users.inactive")];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}><span className={`h-1.5 w-1.5 rounded-full ${dot}`} /> {label}</span>;
}

function IconAction({ label, onClick, icon: Icon, danger, active }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      className={`grid h-9 w-9 place-items-center rounded-lg transition hover:bg-slate-100 ${active ? "bg-brand-50 text-brand-700" : "text-slate-500"} ${danger ? "hover:text-rose-600" : "hover:text-slate-900"}`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

function SuspendModal({ user, onClose, onDone }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true);
    try { await adminApi.setSuspended(user.id, true); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal tone="danger" title={t("admin.users.suspendTitle", { email: user.email })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button><Button variant="danger" onClick={run} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.users.suspendButton")}</Button></>}>
      <p>{t("admin.users.suspendText")}</p>
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

/** Full ban: shows what will be blocked (IPs, browsers, computers, linked addresses), then bans or lifts it. */
function BanModal({ user, onClose, onDone }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { adminApi.banPreview(user.id).then(setInfo).catch((e) => setError(errorText(e))); }, [user.id, errorText]);
  const lifting = !!(info?.banned || user.banned);
  const run = async () => {
    setBusy(true);
    try { await (lifting ? adminApi.unban(user.id) : adminApi.ban(user.id)); onDone(lifting); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const nothing = info && !info.ips.length && !info.devices && !info.computers && !info.hardware;
  return (
    <Modal tone={lifting ? undefined : "danger"} title={t(lifting ? "admin.ban.liftTitle" : "admin.ban.title", { email: user.email })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button>
        <Button variant={lifting ? "primary" : "danger"} onClick={run} disabled={busy || !info}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t(lifting ? "admin.ban.liftButton" : "admin.ban.button")}</Button></>}>
      {!info && !error && <Spinner />}
      {info && lifting && <p>{t("admin.ban.liftText")}</p>}
      {info && !lifting && (
        <>
          <p>{t("admin.ban.text")}</p>
          <ul className="mt-4 space-y-2 rounded-2xl border border-slate-200 p-4 text-sm">
            <li className="flex justify-between gap-3"><span className="text-slate-600">{t("admin.ban.accounts")}</span><span className="text-end font-semibold text-slate-900" dir="ltr">{info.accounts.join(", ")}</span></li>
            <li className="flex justify-between gap-3"><span className="text-slate-600">{t("admin.ban.ips")}</span><span className="text-end font-mono text-xs font-semibold text-slate-900" dir="ltr">{info.ips.length ? info.ips.join(", ") : "–"}</span></li>
            <li className="flex justify-between gap-3"><span className="text-slate-600">{t("admin.ban.browsers")}</span><span className="font-semibold text-slate-900">{info.devices}</span></li>
            <li className="flex justify-between gap-3"><span className="text-slate-600">{t("admin.ban.computers")}</span><span className="font-semibold text-slate-900">{info.computers}</span></li>
            <li className="flex justify-between gap-3"><span className="text-slate-600">{t("admin.ban.hardware")}</span><span className="font-semibold text-slate-900">{info.hardware || 0}</span></li>
          </ul>
          {info.skipped > 0 && <p className="mt-3 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900">{t("admin.ban.skipped", { n: info.skipped })}</p>}
          {nothing && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{t("admin.ban.nothing")}</p>}
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">{t("admin.ban.honest")}</p>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

function ResetModal({ user, onClose, onDone }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [password, setPassword] = useState(randomPassword);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(password); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };
  const run = async () => {
    setBusy(true);
    try { await adminApi.resetPassword(user.id, password); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal title={t("admin.users.resetTitle", { email: user.email })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button><Button onClick={run} disabled={busy || password.length < 8}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.users.setPassword")}</Button></>}>
      <p>{t("admin.users.resetText")}</p>
      <label htmlFor="new-password" className="mt-4 block text-sm font-semibold text-slate-800">{t("admin.users.newPassword")}</label>
      <div className="mt-1.5 flex gap-2">
        <input id="new-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 font-mono text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
        <IconAction label={t("admin.users.generate")} icon={Wand2} onClick={() => setPassword(randomPassword())} />
        <IconAction label={copied ? t("admin.users.copied") : t("admin.users.copy")} icon={copied ? Check : Copy} onClick={copy} />
      </div>
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

const MBYTES = 1024 * 1024;

/** Drive size for one person: any amount up to everything the storage holds. */
function DriveQuotaModal({ user, onClose, onDone }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [info, setInfo] = useState(null);
  const [unit, setUnit] = useState(user.drive?.quota >= 1024 * MBYTES ? "GB" : "MB");
  const [value, setValue] = useState(() => {
    const q = user.drive?.quota || 0;
    return String(q >= 1024 * MBYTES ? +(q / 1024 / MBYTES).toFixed(2) : Math.round(q / MBYTES));
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { adminApi.settings().then((s) => setInfo(s.drive)).catch(() => setInfo({ capacityMb: 1024 })); }, []);
  const maxMb = info?.capacityMb ?? 0;
  const mb = Number(value) * (unit === "GB" ? 1024 : 1);
  const valid = info && Number.isFinite(mb) && mb >= 0 && mb <= maxMb;
  const run = async (quotaMb) => {
    setBusy(true);
    try { await adminApi.setDriveQuota(user.id, quotaMb); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const presets = [100, 500, 1024, 5 * 1024, 10 * 1024].filter((p) => !info || p <= maxMb);
  const fmt = (m) => (m >= 1024 ? `${+(m / 1024).toFixed(1)} GB` : `${m} MB`);
  return (
    <Modal title={t("admin.users.driveTitle", { email: user.email })} onClose={onClose}
      footer={<>
        {user.drive?.custom && <Button variant="ghost" className="me-auto" onClick={() => run(null)} disabled={busy}>{t("admin.users.driveReset")}</Button>}
        <Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button>
        <Button onClick={() => run(Math.round(mb * 100) / 100)} disabled={busy || !valid}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.users.driveSave")}</Button>
      </>}>
      <p>{t("admin.users.driveText")}</p>
      <p className="mt-3 font-semibold text-slate-800">{t("admin.users.driveUsed", { used: formatBytes(user.drive?.used || 0), quota: formatBytes(user.drive?.quota || 0) })}</p>
      {!info ? <Loader2 className="mt-4 h-5 w-5 animate-spin text-slate-400" /> : (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {presets.map((p) => (
              <button key={p} type="button" onClick={() => { setUnit(p >= 1024 ? "GB" : "MB"); setValue(String(p >= 1024 ? p / 1024 : p)); }}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${Math.abs(mb - p) < 0.01 ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 text-slate-700 hover:border-brand-400"}`}><bdi dir="ltr">{fmt(p)}</bdi></button>
            ))}
            <button type="button" onClick={() => { setUnit(maxMb >= 1024 ? "GB" : "MB"); setValue(String(maxMb >= 1024 ? +(maxMb / 1024).toFixed(2) : maxMb)); }}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${Math.abs(mb - maxMb) < 0.01 ? "border-brand-600 bg-brand-600 text-white" : "border-violet-300 bg-violet-50 text-violet-700 hover:border-violet-500"}`}>{t("admin.users.driveMaxBtn", { max: fmt(maxMb) })}</button>
          </div>
          <label htmlFor="drive-quota" className="mt-4 block text-sm font-semibold text-slate-800">{t("admin.users.driveLabel")}</label>
          <div className="mt-1.5 flex items-center gap-2">
            <input id="drive-quota" type="number" min="0" step="any" inputMode="decimal" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)}
              className="w-32 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-center text-lg font-bold tabular-nums text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
            <div className="inline-flex rounded-xl border border-slate-300 p-1">
              {["MB", "GB"].map((u2) => (
                <button key={u2} type="button" aria-pressed={unit === u2} onClick={() => setUnit(u2)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${unit === u2 ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{u2}</button>
              ))}
            </div>
          </div>
          <p className={`mt-2 text-sm ${valid ? "text-slate-500" : "text-rose-600"}`}>{t("admin.users.driveMax", { max: fmt(maxMb) })}</p>
          {info.backend === "kv" && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{t("admin.users.driveKvNote")}</p>}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

function StaffModal({ user, onClose, onDone }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const adding = !user.staff;
  const run = async () => {
    setBusy(true);
    try { await adminApi.setStaff(user.id, adding); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal title={t(adding ? "admin.users.staffAddTitle" : "admin.users.staffRemoveTitle", { email: user.email })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button><Button variant={adding ? "primary" : "danger"} onClick={run} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t(adding ? "admin.users.staffAdd" : "admin.users.staffRemove")}</Button></>}>
      <p>{t(adding ? "admin.users.staffAddText" : "admin.users.staffRemoveText")}</p>
      {adding && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {t("admin.users.staffCan").map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{x}</li>)}
          {t("admin.users.staffCannot").map((x) => <li key={x} className="flex gap-2 text-slate-500"><X className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />{x}</li>)}
        </ul>
      )}
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

function LinkedList({ user, onPick }) {
  const { t } = useI18n();
  const f = useFormatters();
  const list = user.linked?.length ? user.linked : [{ id: user.id, email: user.email, createdAt: user.createdAt, main: true }];
  return (
    <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
      {list.map((a) => (
        <li key={a.id} className={`flex items-center gap-3 px-3 py-2.5 ${a.id === user.id ? "bg-brand-50" : ""}`}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700" aria-hidden="true">{a.email[0].toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            {onPick && a.id !== user.id
              ? <button type="button" onClick={() => onPick(a.email)} className="block truncate font-medium text-brand-700 hover:underline" dir="ltr">{a.email}</button>
              : <span dir="ltr" className="block truncate font-medium text-slate-900">{a.email}</span>}
            <span className="text-xs text-slate-500">{t("admin.users.linkedCreated", { date: f.date(a.createdAt) })}</span>
          </div>
          {a.main && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{t("admin.users.linkedMain")}</span>}
          {a.id === user.id && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-700">{t("admin.users.linkedThis")}</span>}
        </li>
      ))}
    </ul>
  );
}

function LinkedModal({ user, onClose, onPick }) {
  const { t } = useI18n();
  const n = user.linked?.length || 1;
  return (
    <Modal title={t("admin.users.linkedTitle", { email: user.email })} onClose={onClose}
      footer={<Button variant="ghost" onClick={onClose}>{t("admin.users.close")}</Button>}>
      <p>{n > 1 ? t("admin.users.linkedText", { n }) : t("admin.users.linkedNone")}</p>
      <LinkedList user={user} onPick={onPick} />
      <p className="mt-3 text-xs text-slate-500">{t("admin.users.linkedHint")}</p>
    </Modal>
  );
}

function AccountsModal({ user, onClose, onDone }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const used = user.accounts?.used ?? 1;
  const bonus = user.accounts?.tagBonus || 0;
  const [max, setMax] = useState(String((user.accounts?.max ?? 5) - bonus));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const n = Number(max);
  const valid = Number.isInteger(n) && n >= 1 && n <= 100;
  const run = async () => {
    setBusy(true);
    try { await adminApi.setAccountLimit(user.id, n); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal title={t("admin.users.accountsTitle", { email: user.email })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button><Button onClick={run} disabled={busy || !valid}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.users.accountsSave")}</Button></>}>
      <p>{t("admin.users.accountsText")}</p>
      <p className="mt-3 font-semibold text-slate-800">{t("admin.users.accountsUsed", { used, max: user.accounts?.max ?? 5 })}</p>
      {bonus > 0 && <p className="mt-2 rounded-xl bg-[#5865F2]/10 px-3 py-2 text-sm text-slate-700">{t("admin.users.accountsTag", { n: bonus })}</p>}
      <LinkedList user={user} />
      <label htmlFor="accounts-max" className="mt-4 block text-sm font-semibold text-slate-800">{t("admin.users.accountsLabel")}</label>
      <div className="mt-1.5 flex items-center gap-2">
        <button type="button" onClick={() => setMax(String(Math.max(1, (Number(max) || 1) - 1)))} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-300 text-lg font-bold text-slate-700 hover:bg-slate-100" aria-label="-1">−</button>
        <input id="accounts-max" type="number" min="1" max="100" inputMode="numeric" dir="ltr" value={max} onChange={(e) => setMax(e.target.value)}
          className="w-24 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-center text-lg font-bold tabular-nums text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
        <button type="button" onClick={() => setMax(String(Math.min(100, (Number(max) || 0) + 1)))} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-300 text-lg font-bold text-slate-700 hover:bg-slate-100" aria-label="+1">+</button>
      </div>
      {!valid && <p className="mt-2 text-rose-600">{t("errors.accounts_range")}</p>}
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

function DeleteModal({ user, onClose, onDone }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const name = user.email.split("@")[0];
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true);
    try { await adminApi.deleteUser(user.id, confirm); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal tone="danger" title={t("admin.users.deleteTitle", { email: user.email })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button><Button variant="danger" onClick={run} disabled={busy || confirm.toLowerCase() !== name}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.users.deleteButton")}</Button></>}>
      <p>{t("admin.users.deleteText")}</p>
      <label htmlFor="delete-confirm" className="mt-4 block text-sm font-semibold text-slate-800">{t("admin.users.deleteConfirm", { name: <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-900">{name}</code> })}</label>
      <input id="delete-confirm" dir="ltr" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-surface px-3 py-2.5 font-mono text-sm text-slate-900 focus:border-rose-400 focus:outline-none focus:ring-4 focus:ring-rose-200" />
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

/** Recent sign-ups grouped by where they came from, so a burst of duplicate accounts is easy to spot and remove. */
function SignupsModal({ onClose, onDone }) {
  const { t } = useI18n();
  const f = useFormatters();
  const errorText = useErrorText();
  const sg = (k, vars) => t(`admin.signups.${k}`, vars);
  const [hours, setHours] = useState(48);
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setData(null); adminApi.signups(hours).then(setData).catch((e) => setError(errorText(e))); }, [hours, errorText]);

  // Accounts that share a browser, an IP or a VPN network with 2+ others in this window.
  const groups = useMemo(() => {
    const by = (key) => { const m = new Map(); for (const u of data?.users || []) { const k = key(u); if (k) m.set(k, [...(m.get(k) || []), u.id]); } return m; };
    return { device: by((u) => u.device), ip: by((u) => u.ip), net: by((u) => (u.vpn ? u.network : "")) };
  }, [data]);
  const why = (u) => {
    const r = [];
    if (u.device && groups.device.get(u.device)?.length >= 3) r.push(sg("sameDevice", { n: groups.device.get(u.device).length }));
    if (u.ip && groups.ip.get(u.ip)?.length >= 3) r.push(sg("sameIp", { n: groups.ip.get(u.ip).length }));
    if (u.vpn) r.push(sg("vpn"));
    return r;
  };
  const users = data?.users || [];
  const suspicious = users.filter((u) => !u.admin && why(u).length);
  const toggle = (id) => setSel((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const phrase = `delete ${sel.size}`;
  const run = async () => {
    setBusy(true); setError("");
    try { const res = await adminApi.bulkDelete([...sel], confirm.trim()); onDone(res.deleted); }
    catch (e) { setError(errorText(e)); setBusy(false); }
  };

  return (
    <Modal wide tone="danger" title={sg("title")} onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>{t("admin.users.cancel")}</Button>
        <Button variant="danger" onClick={run} disabled={busy || !sel.size || confirm.trim().toLowerCase() !== phrase}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{sg("deleteN", { n: sel.size })}</Button>
      </>}>
      <p>{sg("desc")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {[24, 48, 168].map((h) => (
          <button key={h} type="button" onClick={() => setHours(h)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${hours === h ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 text-slate-700"}`}>{sg(`h${h}`)}</button>
        ))}
        {data && <span className="text-xs text-slate-500">{sg("found", { n: users.length, s: suspicious.length })}</span>}
        {suspicious.length > 0 && <button type="button" onClick={() => setSel(new Set(suspicious.map((u) => u.id)))} className="ms-auto rounded-full bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100">{sg("selectSuspicious", { n: suspicious.length })}</button>}
        {sel.size > 0 && <button type="button" onClick={() => setSel(new Set())} className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">{sg("clear")}</button>}
      </div>
      {!data && !error ? <div className="py-10"><Spinner /></div> : (
        <ul className="mt-3 max-h-[46vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {users.length === 0 && <li className="p-6 text-center text-slate-500">{sg("none")}</li>}
          {users.map((u) => {
            const reasons = why(u);
            return (
              <li key={u.id} className={reasons.length ? "bg-rose-50/40" : ""}>
                <label className={`flex items-start gap-3 px-3 py-2.5 ${u.admin ? "opacity-50" : "cursor-pointer"}`}>
                  <input type="checkbox" disabled={u.admin} checked={sel.has(u.id)} onChange={() => toggle(u.id)} className="mt-1 h-4 w-4 accent-rose-600" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span dir="ltr" className="truncate font-semibold text-slate-900">{u.email}</span>
                      <span className="text-xs text-slate-500">{f.dateTime(u.createdAt)}</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {[u.country, u.network, u.ip && <bdi key="ip" dir="ltr">{u.ip}</bdi>, u.sent ? sg("sent", { n: u.sent }) : sg("neverSent")].filter(Boolean).reduce((a, x, i) => (i ? [...a, " · ", x] : [x]), [])}
                    </span>
                    {reasons.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{reasons.map((r) => <span key={r} className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">{r}</span>)}</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {sel.size > 0 && (
        <>
          <label htmlFor="bulk-confirm" className="mt-4 block text-sm font-semibold text-slate-800">{sg("confirm", { phrase: <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-900">{phrase}</code> })}</label>
          <input id="bulk-confirm" dir="ltr" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-surface px-3 py-2.5 font-mono text-sm text-slate-900 focus:border-rose-400 focus:outline-none focus:ring-4 focus:ring-rose-200" />
          <p className="mt-1.5 text-xs text-slate-500">{sg("final")}</p>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-rose-600">{error}</p>}
    </Modal>
  );
}

function userState(u) {
  if (u.admin) return "admin";
  if (u.suspended) return "suspended";
  const last = u.lastActiveAt || u.lastLoginAt || 0;
  if (!last) return "never";
  const age = Date.now() - last;
  return age < 20 * 60 * 1000 ? "online" : age < 7 * DAY ? "week" : "inactive";
}

const STATE_DOT = { admin: "bg-brand-500", suspended: "bg-rose-500", never: "bg-slate-300", online: "bg-emerald-500", week: "bg-sky-500", inactive: "bg-slate-400" };
const USER_FILTERS = {
  all: () => true,
  online: (u) => userState(u) === "online",
  week: (u) => ["online", "week"].includes(userState(u)),
  inactive: (u) => ["inactive", "never"].includes(userState(u)),
  suspended: (u) => !!u.suspended,
  staff: (u) => !!(u.staff || u.tempAccess),
};
const USER_SORTS = {
  recent: (a, b) => b.createdAt - a.createdAt,
  active: (a, b) => (b.lastActiveAt || b.lastLoginAt || 0) - (a.lastActiveAt || a.lastLoginAt || 0),
  storage: (a, b) => ((b.storageBytes || 0) + (b.drive?.used || 0)) - ((a.storageBytes || 0) + (a.drive?.used || 0)),
  messages: (a, b) => (b.messages || 0) - (a.messages || 0),
};

function UserAvatar({ user, size = "h-10 w-10 text-sm" }) {
  const st = userState(user);
  return (
    <span className="relative shrink-0" aria-hidden="true">
      <span className={`grid place-items-center rounded-full bg-gradient-to-br from-brand-100 to-brand-200 font-bold text-brand-700 ${size}`}>{user.email[0].toUpperCase()}</span>
      <span className={`absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full ring-2 ring-[var(--color-surface,#fff)] ${STATE_DOT[st]} ${st === "online" ? "animate-pulse" : ""}`} />
    </span>
  );
}

function StatBox({ label, value, onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick}
      className={`rounded-2xl border border-slate-200 bg-surface px-3 py-2.5 text-start ${onClick ? "transition hover:border-brand-400 hover:bg-brand-50" : ""}`}>
      <span className="block text-xs font-semibold text-slate-500">{label}</span>
      <span className="mt-0.5 block truncate text-lg font-extrabold tabular-nums text-slate-900"><bdi dir="ltr">{value}</bdi></span>
    </Tag>
  );
}

function ActionRow({ icon: Icon, title, desc, onClick, tone = "default", right }) {
  const tones = { default: "bg-slate-100 text-slate-600", warn: "bg-amber-50 text-amber-700", danger: "bg-rose-50 text-rose-600" };
  return (
    <button type="button" onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition ${tone === "danger" ? "hover:bg-rose-50" : "hover:bg-slate-50"}`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tones[tone]}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-semibold ${tone === "danger" ? "text-rose-700" : "text-slate-900"}`}>{title}</span>
        {desc && <span className="block text-xs text-slate-500">{desc}</span>}
      </span>
      {right}
    </button>
  );
}

function OnOff({ on }) {
  return (
    <span className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${on ? "bg-brand-600" : "bg-slate-300"}`} aria-hidden="true">
      <span className={`absolute h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "start-[1.375rem]" : "start-0.5"}`} />
    </span>
  );
}

function UserDetail({ user, onAction, onPick, onClose }) {
  const { t } = useI18n();
  const f = useFormatters();
  const m = (k) => t(`admin.users.menu.${k}`);
  const v = (k, vars) => t(`admin.users.v2.${k}`, vars);
  const last = user.lastActiveAt || user.lastLoginAt;
  const dq = user.drive?.quota || 0;
  const pct = dq ? Math.min(100, Math.round(((user.drive?.used || 0) / dq) * 100)) : 0;
  return (
    <div className="space-y-5 p-5">
      <div className="flex items-start gap-4">
        <UserAvatar user={user} size="h-14 w-14 text-xl" />
        <div className="min-w-0 flex-1">
          <p dir="ltr" className="truncate text-lg font-extrabold text-slate-900 rtl:text-right">{user.email}</p>
          <p className="mt-0.5 text-sm text-slate-500">{v("joinedAgo", { when: f.date(user.createdAt) })}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5"><StatusPill user={user} /><RolePills user={user} /></div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label={v("close")} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <StatBox label={t("admin.users.messages")} value={f.num(user.messages || 0)} />
        <StatBox label={v("mailStorage")} value={formatBytes(user.storageBytes || 0)} />
        <StatBox label={v("lastActive")} value={last ? f.relative(last) : t("admin.users.never")} />
        <StatBox label={v("addresses")} value={user.admin ? "∞" : user.accounts ? `${user.accounts.used}/${user.accounts.max}` : "–"} onClick={() => onAction("accounts")} />
      </div>
      {user.accounts?.tagBonus > 0 && (
        <p className="-mt-3 flex items-center gap-2 rounded-xl bg-[#5865F2]/10 px-3 py-2 text-xs font-semibold text-[#4752c4] dark:text-[#a5acff]"><DiscordMark className="h-4 w-4" />{v("tag", { n: user.accounts.tagBonus })}</p>
      )}

      <div className="rounded-2xl border border-slate-200 bg-surface p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-slate-800"><HardDrive className="h-4 w-4 text-slate-500" />{v("driveCard")}
            {user.drive?.custom && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">{v("custom")}</span>}
          </span>
          <button type="button" onClick={() => onAction("drive")} className="rounded-lg px-2 py-1 text-xs font-bold text-brand-700 hover:bg-brand-50">{v("driveChange")}</button>
        </div>
        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${pct > 85 ? "bg-rose-500" : pct > 60 ? "bg-amber-500" : "bg-brand-600"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-slate-500"><bdi dir="ltr">{formatBytes(user.drive?.used || 0)} / {formatBytes(dq)}</bdi> · {pct}%</p>
      </div>

      {user.linked?.length > 1 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{v("linked")}</p>
          <LinkedList user={user} onPick={onPick} />
        </div>
      )}

      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{v("manage")}</p>
        <ActionRow icon={KeyRound} title={m("reset")} desc={m("resetDesc")} onClick={() => onAction("reset")} />
        <ActionRow icon={Mails} title={m("accounts")} desc={m("accountsDesc")} onClick={() => onAction("accounts")} />
        {user.discord && (
          <a href={`https://discord.com/users/${user.discord.id}`} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#5865F2] text-white"><DiscordMark className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900"><bdi>{user.discord.globalName || user.discord.username || m("discordUnknown")}</bdi></span>
            <ExternalLink className="h-4 w-4 text-slate-400" />
          </a>
        )}
      </div>

      {!user.admin && (
        <>
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{v("permissions")}</p>
            <ActionRow icon={Headset} title={m("staff")} desc={m("staffDesc")} onClick={() => onAction("staff")} right={<OnOff on={!!user.staff} />} />
            <ActionRow icon={Hourglass} title={m("temp")} desc={m("tempDesc")} onClick={() => onAction("temp")} right={<OnOff on={!!user.tempAccess} />} />
          </div>
          <div className="rounded-2xl border border-rose-200/70 p-1.5">
            <p className="px-3 pb-1 pt-1.5 text-xs font-bold uppercase tracking-wide text-rose-600">{v("danger")}</p>
            {user.suspended
              ? <ActionRow icon={UserCheck} title={m("restore")} desc={m("restoreDesc")} onClick={() => onAction("restore")} />
              : <ActionRow icon={UserX} title={m("suspend")} desc={m("suspendDesc")} tone="warn" onClick={() => onAction("suspend")} />}
            <ActionRow icon={Ban} title={t(user.banned ? "admin.ban.liftRow" : "admin.ban.row")} desc={t(user.banned ? "admin.ban.liftRowDesc" : "admin.ban.rowDesc")} tone="danger" onClick={() => onAction("ban")} />
            <ActionRow icon={Trash2} title={m("delete")} desc={m("deleteDesc")} tone="danger" onClick={() => onAction("delete")} />
          </div>
        </>
      )}
    </div>
  );
}

function UsersTab({ toast }) {
  const { t } = useI18n();
  const f = useFormatters();
  const errorText = useErrorText();
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // { kind, user }
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [selId, setSelId] = useState(null);
  const [sheet, setSheet] = useState(false); // phone: details open over the list
  const v = (k, vars) => t(`admin.users.v2.${k}`, vars);

  const load = useCallback(async (query, append = false, offset = 0) => {
    try {
      const res = await adminApi.users(query, offset);
      setData((prev) => (append && prev ? { total: res.total, users: [...prev.users, ...res.users] } : res));
      setError("");
    } catch (e) { setError(errorText(e)); }
  }, [errorText]);

  useEffect(() => {
    const timer = setTimeout(() => load(q), 250);
    return () => clearTimeout(timer);
  }, [q, load]);

  const counts = useMemo(() => Object.fromEntries(Object.entries(USER_FILTERS).map(([k, fn]) => [k, data ? data.users.filter(fn).length : 0])), [data]);
  const list = useMemo(() => (data ? data.users.filter(USER_FILTERS[filter]).sort(USER_SORTS[sort]) : []), [data, filter, sort]);
  const selected = data?.users.find((u) => u.id === selId) || list[0] || null;

  const restore = async (u) => {
    try { await adminApi.setSuspended(u.id, false); toast(t("admin.users.restoredToast", { email: u.email })); load(q); } catch (e) { toast(errorText(e)); }
  };
  const done = (msgKey, u) => () => { setDialog(null); toast(t(msgKey, { email: u.email })); load(q); };
  const toggleTemp = async (u) => {
    try {
      await adminApi.setTempAccess(u.id, !u.tempAccess);
      toast(t(u.tempAccess ? "admin.users.tempRemovedToast" : "admin.users.tempAddedToast", { email: u.email }));
      load(q);
    } catch (e) { toast(errorText(e)); }
  };
  const act = (u) => (kind) => {
    if (kind === "restore") restore(u);
    else if (kind === "temp") toggleTemp(u);
    else setDialog({ kind, user: u });
  };
  const pickEmail = (email) => {
    const u = data?.users.find((x) => x.email === email);
    if (u) { setFilter("all"); setSelId(u.id); } else setQ(email.split("@")[0]);
  };
  const choose = (u) => { setSelId(u.id); setSheet(true); };

  return (
    <div className="space-y-5">
      <PageHeader title={t("admin.users.title")} subtitle={data ? t("admin.users.subtitle", { n: f.num(data.total) }) : " "}>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-surface px-3 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100 sm:w-72 sm:flex-none">
            <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <input id="user-search" dir="ltr" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("admin.users.search")} aria-label={t("admin.users.search")} className="w-full bg-transparent py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none rtl:text-right" />
          </label>
          <button type="button" onClick={() => setDialog({ kind: "signups" })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100">
            <ShieldAlert className="h-4 w-4" /> {t("admin.signups.open")}
          </button>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={v("sort")}
            className="rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-sm font-semibold text-slate-700 focus:border-brand-500 focus:outline-none">
            {Object.keys(USER_SORTS).map((k) => <option key={k} value={k}>{t(`admin.users.v2.sorts.${k}`)}</option>)}
          </select>
        </div>
      </PageHeader>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label={v("sort")}>
        {Object.keys(USER_FILTERS).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold transition ${filter === k ? "border-brand-600 bg-brand-600 text-white shadow-sm" : "border-slate-200 bg-surface text-slate-700 hover:border-brand-300"}`}>
            {k !== "all" && k !== "staff" && <span className={`h-2 w-2 rounded-full ${filter === k ? "bg-white" : STATE_DOT[k === "week" ? "week" : k]}`} aria-hidden="true" />}
            {t(`admin.users.v2.filters.${k}`)}
            <span className={`rounded-full px-1.5 text-xs tabular-nums ${filter === k ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{counts[k]}</span>
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {!data ? <Spinner /> : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="overflow-hidden">
            {list.length === 0 && <p className="px-4 py-16 text-center text-slate-500">{data.users.length ? v("noMatch") : t("admin.users.empty")}</p>}
            <ul className="divide-y divide-slate-100">
              {list.map((u) => {
                const on = selected?.id === u.id;
                const last = u.lastActiveAt || u.lastLoginAt;
                return (
                  <li key={u.id}>
                    <button type="button" onClick={() => choose(u)} aria-current={on || undefined}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-start transition ${on ? "bg-brand-50" : "hover:bg-slate-50"}`}>
                      <UserAvatar user={u} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span dir="ltr" className="truncate font-semibold text-slate-900">{u.email}</span>
                          {u.admin && <ShieldCheck className="h-4 w-4 shrink-0 text-brand-600" aria-label={t("admin.users.admin")} />}
                          {u.staff && <Headset className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-label={t("admin.users.staffPill")} />}
                          {u.tempAccess && <Hourglass className="h-3.5 w-3.5 shrink-0 text-violet-600" aria-label={t("admin.users.tempPill")} />}
                          {u.accounts?.tagBonus > 0 && <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#5865F2]/15 px-1.5 text-[11px] font-bold text-[#4752c4]" title={v("tag", { n: u.accounts.tagBonus })}><DiscordMark className="h-3 w-3" />+{u.accounts.tagBonus}</span>}
                          {u.linked?.length > 1 && <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-violet-50 px-1.5 text-[11px] font-bold text-violet-700"><Link2 className="h-3 w-3" />{u.linked.length}</span>}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">
                          {last ? f.relative(last) : t("admin.users.never")} · {v("msgs", { n: f.num(u.messages || 0) })} · <bdi dir="ltr">{formatBytes((u.storageBytes || 0) + (u.drive?.used || 0))}</bdi>
                        </span>
                      </span>
                      <span className="hidden sm:block"><StatusPill user={u} /></span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {data.users.length < data.total && (
              <div className="border-t border-slate-200 p-3 text-center">
                <Button variant="ghost" onClick={() => load(q, true, data.users.length)}>{t("admin.users.loadMore")}</Button>
              </div>
            )}
          </Card>

          <Card className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto lg:block">
            {selected ? <UserDetail user={selected} onAction={act(selected)} onPick={pickEmail} />
              : <p className="px-6 py-16 text-center text-slate-500">{v("pick")}</p>}
          </Card>
        </div>
      )}

      {sheet && selected && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/50 lg:hidden" onClick={() => setSheet(false)}>
          <div className="max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={selected.email}>
            <UserDetail user={selected} onAction={act(selected)} onPick={pickEmail} onClose={() => setSheet(false)} />
          </div>
        </div>
      )}

      {dialog?.kind === "suspend" && <SuspendModal user={dialog.user} onClose={() => setDialog(null)} onDone={done("admin.users.suspendedToast", dialog.user)} />}
      {dialog?.kind === "reset" && <ResetModal user={dialog.user} onClose={() => setDialog(null)} onDone={done("admin.users.resetDone", dialog.user)} />}
      {dialog?.kind === "drive" && <DriveQuotaModal user={dialog.user} onClose={() => setDialog(null)} onDone={done("admin.users.driveDone", dialog.user)} />}
      {dialog?.kind === "staff" && <StaffModal user={dialog.user} onClose={() => setDialog(null)} onDone={done(dialog.user.staff ? "admin.users.staffRemovedToast" : "admin.users.staffAddedToast", dialog.user)} />}
      {dialog?.kind === "linked" && <LinkedModal user={dialog.user} onClose={() => setDialog(null)} onPick={(email) => { setDialog(null); pickEmail(email); }} />}
      {dialog?.kind === "accounts" && <AccountsModal user={dialog.user} onClose={() => setDialog(null)} onDone={done("admin.users.accountsDone", dialog.user)} />}
      {dialog?.kind === "signups" && <SignupsModal onClose={() => setDialog(null)} onDone={(n) => { setDialog(null); toast(t("admin.signups.deletedToast", { n })); load(q); }} />}
      {dialog?.kind === "ban" && <BanModal user={dialog.user} onClose={() => setDialog(null)} onDone={(lifted) => { setDialog(null); toast(t(lifted ? "admin.ban.liftedToast" : "admin.ban.bannedToast", { email: dialog.user.email })); load(q); }} />}
      {dialog?.kind === "delete" && <DeleteModal user={dialog.user} onClose={() => setDialog(null)} onDone={done("admin.users.deletedToast", dialog.user)} />}
    </div>
  );
}

/* ---------- Drive ---------- */

const DRIVE_KINDS = [
  { id: "videos", icon: Film, color: "bg-rose-500" },
  { id: "images", icon: ImageIcon, color: "bg-sky-500" },
  { id: "archives", icon: Archive, color: "bg-amber-500" },
  { id: "docs", icon: FileText, color: "bg-emerald-500" },
  { id: "audio", icon: Music, color: "bg-violet-500" },
  { id: "other", icon: FileIcon, color: "bg-slate-400" },
];
const kindOfMime = (mime = "") => (/^image\//.test(mime) ? "images" : /^video\//.test(mime) ? "videos" : /^audio\//.test(mime) ? "audio"
  : /zip|rar|7z|tar|compressed/.test(mime) ? "archives" : /pdf|^text\/|word|sheet|presentation|document/.test(mime) ? "docs" : "other");

function DriveStat({ icon: Icon, label, value, sub, tone = "bg-brand-50 text-brand-700" }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{label}</p>
          <p className="truncate text-xl font-extrabold tabular-nums text-slate-900"><bdi dir="ltr">{value}</bdi></p>
        </div>
      </div>
      {sub && <div className="mt-3 text-xs text-slate-500">{sub}</div>}
    </Card>
  );
}

function DriveTab({ toast }) {
  const { t } = useI18n();
  const f = useFormatters();
  const errorText = useErrorText();
  const d = (k, vars) => t(`admin.drive.${k}`, vars);
  const [stats, setStats] = useState(null);
  const [people, setPeople] = useState(null);
  const [files, setFiles] = useState(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("size");
  const [owner, setOwner] = useState(null); // { id, email }
  const [confirm, setConfirm] = useState(null); // file to delete
  const [quotaFor, setQuotaFor] = useState(null);
  const [error, setError] = useState("");

  const loadTop = useCallback(() => {
    adminApi.driveStats().then(setStats).catch((e) => setError(errorText(e)));
    adminApi.driveUsers().then((r) => setPeople(r.users)).catch(() => setPeople([]));
  }, [errorText]);
  const loadFiles = useCallback((append = false, offset = 0) => {
    adminApi.driveFiles({ q, filter, sort, user: owner?.id || 0, offset })
      .then((r) => setFiles((prev) => (append && prev ? { total: r.total, files: [...prev.files, ...r.files] } : r)))
      .catch((e) => setError(errorText(e)));
  }, [q, filter, sort, owner, errorText]);
  useEffect(() => { loadTop(); }, [loadTop]);
  useEffect(() => { const tm = setTimeout(() => loadFiles(), 250); return () => clearTimeout(tm); }, [loadFiles]);

  const open = async (file) => {
    try { window.open(await adminApi.driveFileLink(file.id), "_blank", "noopener"); } catch (e) { toast(errorText(e)); }
  };
  const unshare = async (file) => {
    try { await adminApi.driveUnshare(file.id); toast(d("unsharedToast", { name: file.name })); loadFiles(); loadTop(); } catch (e) { toast(errorText(e)); }
  };
  const remove = async () => {
    const file = confirm;
    try { await adminApi.driveDelete(file.id); setConfirm(null); toast(d("deletedToast", { name: file.name })); loadFiles(); loadTop(); } catch (e) { toast(errorText(e)); }
  };

  const pct = stats?.capacity ? Math.min(100, (stats.used / stats.capacity) * 100) : 0;
  const kindTotal = stats ? Object.values(stats.kinds || {}).reduce((n, k) => n + k.bytes, 0) : 0;

  return (
    <div className="space-y-5">
      <PageHeader title={d("title")} subtitle={d("subtitle")} />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {!stats ? <Spinner /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <DriveStat icon={HardDrive} label={d("used")} value={formatBytes(stats.used)}
              sub={<>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${pct > 85 ? "bg-rose-500" : pct > 60 ? "bg-amber-500" : "bg-brand-600"}`} style={{ width: `${Math.max(pct, 1)}%` }} /></div>
                <p className="mt-1.5">{d("of", { cap: <bdi dir="ltr">{formatBytes(stats.capacity)}</bdi>, pct: pct < 1 ? pct.toFixed(2) : Math.round(pct) })} · {stats.backend === "r2" ? "Cloudflare R2" : "KV"}</p>
              </>} />
            <DriveStat icon={FileIcon} label={d("files")} value={f.num(stats.files)} tone="bg-emerald-50 text-emerald-700"
              sub={d("filesSub", { folders: f.num(stats.folders), people: f.num(stats.owners) })} />
            <DriveStat icon={Link2} label={d("shared")} value={f.num(stats.shared)} tone="bg-violet-50 text-violet-700"
              sub={d("sharedSub", { n: f.num(stats.downloads) })} />
            <DriveStat icon={ArrowUpRight} label={d("today")} value={f.num(stats.today.files)} tone="bg-amber-50 text-amber-700"
              sub={<>{d("todaySub", { size: <bdi dir="ltr">{formatBytes(stats.today.bytes)}</bdi> })}{stats.uploadsInProgress > 0 && <> · {d("uploading", { n: stats.uploadsInProgress })}</>}</>} />
          </div>

          <Card className="p-5">
            <h2 className="font-bold text-slate-900">{d("byType")}</h2>
            <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-slate-100">
              {DRIVE_KINDS.map(({ id, color }) => {
                const b = stats.kinds?.[id]?.bytes || 0;
                return b ? <div key={id} className={color} style={{ width: `${(b / (kindTotal || 1)) * 100}%` }} title={t(`admin.drive.kinds.${id}`)} /> : null;
              })}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {DRIVE_KINDS.map(({ id, icon: Icon, color }) => (
                <button key={id} type="button" onClick={() => setFilter(filter === id ? "all" : id)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-start transition ${filter === id ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:border-brand-300"}`}>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${color}`} aria-hidden="true" />
                  <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-800">{t(`admin.drive.kinds.${id}`)}</span>
                    <span className="block text-xs text-slate-500"><bdi dir="ltr">{formatBytes(stats.kinds?.[id]?.bytes || 0)}</bdi> · {f.num(stats.kinds?.[id]?.n || 0)}</span>
                  </span>
                </button>
              ))}
            </div>
          </Card>
        </>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <h2 className="border-b border-slate-100 px-4 py-3 font-bold text-slate-900">{d("topUsers")}</h2>
          {!people ? <Spinner /> : people.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">{d("noUsers")}</p> : (
            <ul className="max-h-[620px] divide-y divide-slate-100 overflow-y-auto">
              {people.map((u) => {
                const p = u.quota ? Math.min(100, (u.used / u.quota) * 100) : 0;
                const on = owner?.id === u.id;
                return (
                  <li key={u.id} className={on ? "bg-brand-50" : ""}>
                    <div className="flex items-center gap-3 px-4 py-3">
                      <button type="button" onClick={() => setOwner(on ? null : { id: u.id, email: u.email })} className="min-w-0 flex-1 text-start">
                        <span dir="ltr" className="block truncate text-sm font-semibold text-slate-900 rtl:text-right">{u.email}</span>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${p > 85 ? "bg-rose-500" : p > 60 ? "bg-amber-500" : "bg-brand-600"}`} style={{ width: `${Math.max(p, 2)}%` }} /></span>
                        <span className="mt-1 block text-xs text-slate-500"><bdi dir="ltr">{formatBytes(u.used)} / {u.admin ? "∞" : formatBytes(u.quota)}</bdi> · {d("nFiles", { n: f.num(u.files) })}{u.shared ? ` · ${d("nShared", { n: u.shared })}` : ""}</span>
                      </button>
                      {!u.admin && (
                        <button type="button" onClick={() => setQuotaFor(u)} aria-label={d("changeQuota")} title={d("changeQuota")}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-brand-700"><HardDrive className="h-4 w-4" /></button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="space-y-3 border-b border-slate-100 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-surface px-3 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100">
                <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={d("search")} aria-label={d("search")} className="w-full bg-transparent py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none" />
              </label>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={d("sort")}
                className="rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-sm font-semibold text-slate-700 focus:border-brand-500 focus:outline-none">
                <option value="size">{d("sortSize")}</option>
                <option value="new">{d("sortNew")}</option>
              </select>
            </div>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
              {["all", "shared", "big"].map((k) => (
                <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${filter === k ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-surface text-slate-700 hover:border-brand-300"}`}>
                  {d(`filters.${k}`)}
                </button>
              ))}
              {!["all", "shared", "big"].includes(filter) && (
                <button type="button" onClick={() => setFilter("all")} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand-600 bg-brand-600 px-3.5 py-1.5 text-sm font-semibold text-white">
                  {t(`admin.drive.kinds.${filter}`)} <X className="h-3.5 w-3.5" />
                </button>
              )}
              {owner && (
                <button type="button" onClick={() => setOwner(null)} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-violet-300 bg-violet-50 px-3.5 py-1.5 text-sm font-semibold text-violet-800">
                  <bdi dir="ltr">{owner.email}</bdi> <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          {!files ? <Spinner /> : files.files.length === 0 ? <p className="px-4 py-16 text-center text-slate-500">{d("noFiles")}</p> : (
            <ul className="divide-y divide-slate-100">
              {files.files.map((file) => {
                const kind = DRIVE_KINDS.find((k) => k.id === kindOfMime(file.mime)) || DRIVE_KINDS[5];
                const Icon = kind.icon;
                return (
                  <li key={file.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white ${kind.color}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900"><bdi dir="auto">{file.name}</bdi></p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        <button type="button" onClick={() => setOwner({ id: file.userId, email: file.owner })} className="hover:text-brand-700 hover:underline"><bdi dir="ltr">{file.owner}</bdi></button>
                        {" · "}<bdi dir="ltr">{formatBytes(file.size)}</bdi>{" · "}{f.relative(file.createdAt)}
                      </p>
                    </div>
                    {file.shared && <span className="hidden shrink-0 items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700 sm:inline-flex"><Link2 className="h-3.5 w-3.5" />{d("downloads", { n: file.downloads })}</span>}
                    <div className="flex shrink-0 items-center">
                      <button type="button" onClick={() => open(file)} aria-label={d("open")} title={d("open")} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-brand-700"><Eye className="h-4 w-4" /></button>
                      {file.shared && <button type="button" onClick={() => unshare(file)} aria-label={d("unshare")} title={d("unshare")} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-violet-50 hover:text-violet-700"><Link2Off className="h-4 w-4" /></button>}
                      <button type="button" onClick={() => setConfirm(file)} aria-label={d("delete")} title={d("delete")} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {files && files.files.length < files.total && (
            <div className="border-t border-slate-200 p-3 text-center"><Button variant="ghost" onClick={() => loadFiles(true, files.files.length)}>{d("more", { n: f.num(files.total - files.files.length) })}</Button></div>
          )}
          <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">{d("auditNote")}</p>
        </Card>
      </div>

      {confirm && (
        <Modal tone="danger" title={d("deleteTitle")} onClose={() => setConfirm(null)}
          footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>{t("admin.users.cancel")}</Button><Button variant="danger" onClick={remove}><Trash2 className="h-4 w-4" />{d("delete")}</Button></>}>
          <p>{d("deleteText", { name: <bdi dir="auto" className="font-semibold">{confirm.name}</bdi>, owner: <bdi dir="ltr">{confirm.owner}</bdi>, size: <bdi dir="ltr">{formatBytes(confirm.size)}</bdi> })}</p>
        </Modal>
      )}
      {quotaFor && <DriveQuotaModal user={{ id: quotaFor.id, email: quotaFor.email, drive: { used: quotaFor.used, quota: quotaFor.quota } }} onClose={() => setQuotaFor(null)} onDone={() => { setQuotaFor(null); toast(t("admin.users.driveDone", { email: quotaFor.email })); loadTop(); }} />}
    </div>
  );
}

/* ---------- Reports ---------- */

const REPORT_TONE = {
  bug: "bg-rose-50 text-rose-700",
  idea: "bg-violet-50 text-violet-700",
  spam: "bg-amber-50 text-amber-800",
  account: "bg-sky-50 text-sky-700",
  other: "bg-slate-100 text-slate-700",
};

/** "Mozilla/5.0 (iPhone…) … Safari" → "Safari · iPhone" */
function deviceName(ua = "") {
  const os = /iPhone|iPad/.test(ua) ? (ua.match(/iPhone|iPad/)[0]) : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return [browser, os].filter(Boolean).join(" · ") || ua.slice(0, 40);
}

/** Screenshots on a report: loaded when the card shows, click to see full size. */
function ReportImages({ id, n }) {
  const { t } = useI18n();
  const [list, setList] = useState(null);
  const [big, setBig] = useState(null);
  useEffect(() => { adminApi.reportImages(id).then((r) => setList(r.images || [])).catch(() => setList([])); }, [id]);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {!list ? Array.from({ length: n }, (_, i) => <span key={i} className="h-20 w-28 animate-pulse rounded-xl bg-slate-100" />)
        : list.map((src, i) => (
          <button key={i} type="button" onClick={() => setBig(src)} className="overflow-hidden rounded-xl border border-slate-200 hover:ring-4 hover:ring-brand-100">
            <img src={src} alt={t("report.imageAlt", { n: i + 1 })} className="h-20 w-28 object-cover" />
          </button>
        ))}
      {big && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onClick={() => setBig(null)} role="dialog" aria-modal="true">
          <img src={big} alt="" className="max-h-[90dvh] max-w-[95vw] rounded-xl shadow-2xl" />
          <button type="button" onClick={() => setBig(null)} aria-label={t("discordBonus.close")} className="absolute end-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-slate-900"><X className="h-5 w-5" /></button>
        </div>
      )}
    </div>
  );
}

function ReportsTab({ toast, onCount }) {
  const { t } = useI18n();
  const f = useFormatters();
  const errorText = useErrorText();
  const [status, setStatus] = useState("open");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async (s) => {
    try {
      const res = await adminApi.reports(s);
      setData(res);
      onCount(res.open);
      setError("");
    } catch (e) { setError(errorText(e)); }
  }, [errorText, onCount]);

  useEffect(() => { setData(null); load(status); }, [status, load]);

  const act = async (fn, msg) => {
    try { await fn(); toast(t(msg)); load(status); } catch (e) { toast(errorText(e)); }
  };

  const filters = [["open", data?.open], ["resolved", data?.resolved], ["all", data ? data.open + data.resolved : undefined]];

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.reports.title")} subtitle={t("admin.reports.subtitle")}>
        <div className="flex flex-wrap gap-2" role="tablist">
          {filters.map(([id, n]) => (
            <button key={id} type="button" role="tab" aria-selected={status === id} onClick={() => setStatus(id)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${status === id ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-600 hover:bg-slate-100"}`}>
              {t(`admin.reports.filters.${id}`)}{n !== undefined && <span className="ms-1.5 tabular-nums opacity-70">{f.num(n)}</span>}
            </button>
          ))}
        </div>
      </PageHeader>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {!data ? <Spinner /> : data.reports.length === 0 ? (
        <Card className="px-6 py-14 text-center">
          <Flag className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 font-semibold text-slate-700">{t(status === "open" ? "admin.reports.emptyOpen" : "admin.reports.empty")}</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.reports.map((r) => (
            <Card key={r.id} className={`p-5 ${r.status === "resolved" ? "opacity-75" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${REPORT_TONE[r.category] || REPORT_TONE.other}`}>{t(`report.categories.${r.category}`)}</span>
                {r.status === "resolved" && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"><Check className="h-3.5 w-3.5" /> {t("admin.reports.resolved")}</span>}
                <span dir="ltr" className="text-sm font-semibold text-slate-800">{r.email}</span>
                <span className="text-sm text-slate-500">· {f.relative(r.createdAt)}</span>
              </div>
              <p dir="auto" className="mt-3 whitespace-pre-wrap break-words leading-relaxed text-slate-800 [unicode-bidi:plaintext]">{r.message}</p>
              {r.images > 0 && <ReportImages id={r.id} n={r.images} />}
              <p className="mt-2 text-xs text-slate-400"><bdi dir="ltr">{r.page || "/"}</bdi>{r.userAgent && <> · <bdi dir="ltr">{deviceName(r.userAgent)}</bdi></>}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {r.status === "open"
                  ? <Button onClick={() => act(() => adminApi.setReportStatus(r.id, "resolved"), "admin.reports.resolvedToast")}><Check className="h-4 w-4" /> {t("admin.reports.resolve")}</Button>
                  : <Button variant="ghost" onClick={() => act(() => adminApi.setReportStatus(r.id, "open"), "admin.reports.reopenedToast")}><RotateCcw className="h-4 w-4" /> {t("admin.reports.reopen")}</Button>}
                <Button variant="ghost" onClick={() => act(() => adminApi.deleteReport(r.id), "admin.reports.deletedToast")}><Trash2 className="h-4 w-4" /> {t("admin.reports.delete")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Broadcast ---------- */

function InboxPreview({ subject, body }) {
  const { t } = useI18n();
  const empty = !subject.trim() && !body.trim();
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <Eye className="h-3.5 w-3.5" aria-hidden="true" /> {t("admin.broadcast.preview")}
      </div>
      {empty ? (
        <p className="px-5 py-16 text-center text-sm text-slate-500">{t("admin.broadcast.previewEmpty")}</p>
      ) : (
        <div className="p-5">
          <div className="flex items-center gap-3">
            <LogoMark size={40} />
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{t("admin.broadcast.fromName")} <bdi dir="ltr" className="font-normal text-slate-500">&lt;team@{BRAND.domain}&gt;</bdi></p>
              <p className="text-xs text-slate-500">{new Date().toLocaleString()}</p>
            </div>
          </div>
          <h3 dir="auto" className="mt-4 text-xl font-bold text-slate-900">{subject || "…"}</h3>
          <p dir="auto" className="mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 [unicode-bidi:plaintext]">{body}</p>
        </div>
      )}
    </Card>
  );
}

function BroadcastTab({ toast }) {
  const { t } = useI18n();
  const f = useFormatters();
  const errorText = useErrorText();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(null); // "test" | "all"
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(null);
  const [recipients, setRecipients] = useState(null);

  const loadHistory = useCallback(() => {
    adminApi.broadcasts().then((r) => setHistory(r.broadcasts)).catch(() => setHistory([]));
    adminApi.stats().then((s) => setRecipients(s.recipients)).catch(() => {});
  }, []);
  useEffect(loadHistory, [loadHistory]);

  const ready = subject.trim() && body.trim();
  const send = async (test) => {
    setBusy(test ? "test" : "all");
    setError("");
    try {
      const res = await adminApi.sendBroadcast(subject.trim(), body.trim(), test);
      toast(test ? t("admin.broadcast.testSent") : t("admin.broadcast.sent", { n: f.num(res.recipients) }));
      if (!test) { setSubject(""); setBody(""); loadHistory(); }
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
    setConfirming(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.broadcast.title")} subtitle={t("admin.broadcast.subtitle")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <p className="text-sm font-semibold text-slate-700">{t("admin.broadcast.templates")}</p>
          <div className="mt-2 space-y-3">
            {t("admin.broadcast.tplGroups").map((group) => (
              <div key={group.name}>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{group.name}</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {group.items.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => { setSubject(tpl.subject); setBody(tpl.body); setError(""); }}
                      aria-pressed={subject === tpl.subject}
                      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${subject === tpl.subject ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-700 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"}`}
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">{t("admin.broadcast.tplHint")}</p>
          <label htmlFor="bc-subject" className="mt-5 block text-sm font-semibold text-slate-800">{t("admin.broadcast.subject")}</label>
          <input id="bc-subject" dir="auto" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t("admin.broadcast.subjectPlaceholder")} maxLength={300} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-surface px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
          <label htmlFor="bc-body" className="mt-4 block text-sm font-semibold text-slate-800">{t("admin.broadcast.body")}</label>
          <textarea id="bc-body" dir="auto" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("admin.broadcast.bodyPlaceholder")} rows={10} className="mt-1.5 w-full resize-y rounded-xl border border-slate-300 bg-surface px-4 py-3 leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 [unicode-bidi:plaintext]" />
          {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => setConfirming(true)} disabled={!ready || !!busy}><Send className="h-4 w-4 rtl:-scale-x-100" /> {t("admin.broadcast.sendAll")}</Button>
            <Button variant="ghost" onClick={() => send(true)} disabled={!ready || !!busy}>{busy === "test" && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.broadcast.sendTest")}</Button>
          </div>
        </Card>
        <InboxPreview subject={subject} body={body} />
      </div>

      <Card className="p-5">
        <h2 className="font-bold text-slate-900">{t("admin.broadcast.history")}</h2>
        {!history ? <Spinner /> : history.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">{t("admin.broadcast.historyEmpty")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {history.map((b) => {
              const pct = b.recipients ? Math.round((b.read / b.recipients) * 100) : 0;
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="truncate font-medium text-slate-900">{b.subject}</p>
                    <p className="text-xs text-slate-500">{f.dateTime(b.createdAt)} · {t("admin.broadcast.recipients", { n: f.num(b.recipients) })}</p>
                  </div>
                  <div className="flex w-44 items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200" role="presentation">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--color-chart)" }} />
                    </div>
                    <span className="w-16 text-end text-xs tabular-nums text-slate-600">{t("admin.broadcast.readRate", { p: pct })}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {confirming && (
        <Modal title={t("admin.broadcast.confirmTitle", { n: f.num(recipients ?? 0) })} onClose={() => !busy && setConfirming(false)}
          footer={<><Button variant="ghost" onClick={() => setConfirming(false)} disabled={!!busy}>{t("admin.broadcast.cancel")}</Button><Button onClick={() => send(false)} disabled={!!busy}>{busy === "all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}{t("admin.broadcast.confirmButton")}</Button></>}>
          <p>{t("admin.broadcast.confirmText", { n: f.num(recipients ?? 0) })}</p>
          <p dir="auto" className="mt-3 rounded-lg bg-slate-100 px-3 py-2 font-medium text-slate-800">{subject}</p>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Settings ---------- */

/** Discord bot: setup checklist + "register commands" button. */
function DiscordCard({ toast }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { adminApi.discord().then(setD).catch(() => setD({})); }, []);

  const register = async () => {
    setBusy(true);
    try { const r = await adminApi.discordRegister(); toast(t("admin.discord.registered", { n: r.commands })); } catch (e) { toast(errorText(e)); }
    setBusy(false);
  };

  const Item = ({ done, children }) => (
    <li className="flex items-start gap-2.5">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${done ? "bg-emerald-500 text-white" : "border-2 border-slate-300"}`}>{done && <Check className="h-3.5 w-3.5" />}</span>
      <span className={done ? "text-slate-500" : "text-slate-800"}>{children}</span>
    </li>
  );

  return (
    <Card className="p-5">
      <h2 className="font-bold text-slate-900">{t("admin.discord.title")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t("admin.discord.text")}</p>
      {!d ? <Spinner /> : (
        <>
          <ol className="mt-4 space-y-2.5 text-sm">
            <Item done={!!d.appId && d.hasPublicKey}>{t("admin.discord.stepIds")}</Item>
            <Item done={d.hasToken}>{t("admin.discord.stepToken")}</Item>
            <Item done={false}>{t("admin.discord.stepEndpoint")} <code dir="ltr" className="mt-1 block w-fit max-w-full break-all rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800">https://api.{BRAND.domain}/api/discord/interactions</code></Item>
            <Item done={d.linked}>{t("admin.discord.stepInvite")}</Item>
            <Item done={d.linked}>{t("admin.discord.stepSetup")}</Item>
          </ol>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={register} disabled={busy || !d.appId || !d.hasToken}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.discord.register")}</Button>
            {d.inviteUrl && <a href={d.inviteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">{t("admin.discord.invite")}</a>}
          </div>
          {d.linked && (
            <p className="mt-4 text-sm text-slate-600">
              {t("admin.discord.linked")} {d.logChannels > 0 && <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">{t("admin.discord.logChannels", { n: d.logChannels })}</span>} {["updates", "role"].map((k) => <span key={k} className={`ms-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${d.channels?.[k] ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{t(`admin.discord.ch.${k}`)}</span>)}
            </p>
          )}
        </>
      )}
    </Card>
  );
}

/** Give or take Discord roles through the bot (e.g. to a new account after losing the old one). */
function DiscordRolesCard({ toast }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const r = (k, vars) => t(`admin.discordRoles.${k}`, vars);
  const [roles, setRoles] = useState(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [member, setMember] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { adminApi.discordRoles().then((d) => setRoles(d.roles)).catch((e) => setError(errorText(e))); }, [errorText]);

  const search = async (e) => {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    setBusy("search"); setError(""); setMember(null);
    try { setFound((await adminApi.discordMembers(q.trim())).members); } catch (err) { setError(errorText(err)); }
    setBusy("");
  };
  const toggle = async (role) => {
    const give = !member.roles.includes(role.id);
    setBusy(role.id); setError("");
    try {
      await adminApi.discordMemberRole(member.id, role.id, give, member.username, role.name);
      setMember((m) => ({ ...m, roles: give ? [...m.roles, role.id] : m.roles.filter((x) => x !== role.id) }));
      toast(r(give ? "given" : "taken", { role: role.name }));
    } catch (err) { setError(errorText(err)); }
    setBusy("");
  };
  const hex = (c) => (c ? `#${c.toString(16).padStart(6, "0")}` : "#94a3b8");

  return (
    <Card className="p-5">
      <h2 className="font-bold text-slate-900">{r("title")}</h2>
      <p className="mt-1 text-sm text-slate-500">{r("text")}</p>
      <form onSubmit={search} className="mt-4 flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} dir="auto" placeholder={r("search")} aria-label={r("search")}
          className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
        <Button type="submit" disabled={busy === "search" || q.trim().length < 2}>{busy === "search" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}{r("find")}</Button>
      </form>
      <p className="mt-1.5 text-xs text-slate-500">{r("searchHint")}</p>

      {found && !member && (
        found.length === 0 ? <p className="mt-3 text-sm text-slate-600">{r("none")}</p> : (
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {found.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setMember(m)} className="flex w-full items-center gap-3 px-3 py-2.5 text-start hover:bg-slate-50">
                  {m.avatar ? <img src={m.avatar} alt="" className="h-8 w-8 rounded-full" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">{(m.name || "?")[0]}</span>}
                  <span className="min-w-0"><span className="block truncate font-semibold text-slate-900"><bdi>{m.name}</bdi></span><span dir="ltr" className="block truncate text-xs text-slate-500">@{m.username} · {m.id}</span></span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      {member && (
        <div className="mt-4 rounded-xl border border-slate-200 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-slate-700">{r("rolesFor", { name: <bdi key="n" className="font-semibold text-slate-900">{member.name}</bdi> })}</p>
            <button type="button" onClick={() => setMember(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-800">{r("back")}</button>
          </div>
          {!roles ? <Spinner /> : (
            <ul className="mt-3 space-y-1.5">
              {roles.map((role) => {
                const has = member.roles.includes(role.id);
                return (
                  <li key={role.id}>
                    <label className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${role.assignable ? "cursor-pointer hover:bg-slate-50" : "opacity-60"}`}>
                      <input type="checkbox" checked={has} disabled={!role.assignable || !!busy} onChange={() => toggle(role)} className="h-4 w-4 accent-brand-600" />
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: hex(role.color) }} />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-900"><bdi>{role.name}</bdi></span>
                      {role.admin && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{r("adminRole")}</span>}
                      {!role.assignable && <span className="text-[11px] text-slate-500">{role.managed ? r("managed") : r("tooHigh")}</span>}
                      {busy === role.id && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </Card>
  );
}

/** Nightly backups (account data in KV) + how to roll the whole database back with Time Travel. */
function BackupCard({ toast }) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const b = (k, vars) => t(`admin.backup.${k}`, vars);
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState("");
  const load = () => adminApi.backups().then((r) => setList(r.backups)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const now = async () => {
    setBusy("now");
    try { const r = await adminApi.backupNow(); toast(b("done", { n: r.rows })); await load(); } catch (e) { toast(errorText(e)); }
    setBusy("");
  };
  const dl = async (day) => { setBusy(day); try { await adminApi.backupDownload(day); } catch (e) { toast(errorText(e)); } setBusy(""); };
  const restoreCmd = "npx wrangler d1 time-travel restore ranilix-email --timestamp=2026-12-01T10:00:00+02:00";
  return (
    <Card className="p-5">
      <h2 className="font-bold text-slate-900">{b("title")}</h2>
      <p className="mt-1 text-sm text-slate-500">{b("text")}</p>
      {!list ? <Spinner /> : (
        <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {list.length === 0 && <li className="p-4 text-sm text-slate-500">{b("none")}</li>}
          {list.slice(0, 7).map((x) => (
            <li key={x.day} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-semibold text-slate-900">{new Date(x.day).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}</span>
                <span className="ms-2 text-xs text-slate-500">{b("rows", { n: (x.rows || 0).toLocaleString(locale) })} · <bdi dir="ltr">{formatBytes(x.bytes || 0)}</bdi></span>
              </span>
              <Button variant="ghost" onClick={() => dl(x.day)} disabled={!!busy}>{busy === x.day ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{b("download")}</Button>
            </li>
          ))}
        </ul>
      )}
      <Button className="mt-3" onClick={now} disabled={!!busy}>{busy === "now" && <Loader2 className="h-4 w-4 animate-spin" />}{b("now")}</Button>
      <details className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold text-slate-900">{b("restoreTitle")}</summary>
        <p className="mt-2">{b("restoreText")}</p>
        <code dir="ltr" className="mt-2 block break-all rounded bg-slate-900 px-2 py-1.5 text-xs text-slate-100">{restoreCmd}</code>
        <p className="mt-2 text-xs text-slate-500">{b("restoreNote")}</p>
      </details>
    </Card>
  );
}

function WeeklyReportCard({ toast }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { const r = await adminApi.weeklyReport(); toast(t("admin.weekly.sent", { n: r.signups?.[0] ?? 0 })); } catch (e) { toast(errorText(e)); }
    setBusy(false);
  };
  return (
    <Card className="p-5">
      <h2 className="font-bold text-slate-900">{t("admin.weekly.title")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t("admin.weekly.text")}</p>
      <Button className="mt-3" onClick={send} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.weekly.now")}</Button>
    </Card>
  );
}

function DriveSettingsCard({ s, save, saving }) {
  const { t } = useI18n();
  const [def, setDef] = useState(String(s.driveDefaultMb ?? 100));
  const [cap, setCap] = useState(String(Math.round((s.drive?.capacityMb || 1024) / 1024)));
  const [usage, setUsage] = useState(null);
  useEffect(() => { adminApi.stats().then((st) => setUsage({ used: st.driveUsed || 0, capacity: st.driveCapacity || 0 })).catch(() => {}); }, []);
  const d = s.drive || { backend: "kv", capacityMb: 1024, maxFileMb: 24 };
  const n = Number(def);
  const valid = Number.isFinite(n) && n >= 0 && n <= d.capacityMb;
  const pct = usage?.capacity ? Math.min(100, (usage.used / usage.capacity) * 100) : 0;
  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 font-bold text-slate-900"><HardDrive className="h-4.5 w-4.5 text-brand-600" /> {t("admin.settings.driveTitle")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t(d.backend === "r2" ? "admin.settings.driveR2" : "admin.settings.driveKv", { cap: d.capacityMb >= 1024 ? `${d.capacityMb / 1024} GB` : `${d.capacityMb} MB`, file: d.maxFileMb })}</p>
      {usage && (
        <div className="mt-4">
          <div className="flex justify-between text-sm"><span className="font-semibold text-slate-800">{t("admin.settings.driveUsage")}</span><span className="tabular-nums text-slate-600"><bdi dir="ltr">{formatBytes(usage.used)} / {formatBytes(usage.capacity)}</bdi></span></div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${pct > 90 ? "bg-rose-500" : "bg-brand-600"}`} style={{ width: `${Math.max(pct, usage.used ? 1 : 0)}%` }} /></div>
        </div>
      )}
      {d.backend === "r2" && (() => {
        const g = Number(cap);
        const okCap = Number.isInteger(g) && g >= 1 && g <= (d.maxCapGb || 2000);
        const cost = Math.max(0, g - 10) * 0.015;
        return (
          <div className="mt-5 rounded-xl border border-slate-200 p-4">
            <label htmlFor="drive-cap" className="block text-sm font-semibold text-slate-800">{t("admin.settings.driveCap")}</label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <input id="drive-cap" type="number" min="1" max={d.maxCapGb || 2000} dir="ltr" value={cap} onChange={(e) => setCap(e.target.value)}
                className="w-32 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-center font-bold tabular-nums text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
              <span className="text-sm font-semibold text-slate-600">GB</span>
              {[10, 100, 500, 1000].map((p) => (
                <button key={p} type="button" onClick={() => setCap(String(p))} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${g === p ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 text-slate-700 hover:border-brand-400"}`}><bdi dir="ltr">{p} GB</bdi></button>
              ))}
              <Button onClick={() => save({ driveCapGb: g })} disabled={saving || !okCap}>{t("admin.settings.save")}</Button>
            </div>
            <p className={`mt-2 text-sm ${okCap ? "text-slate-600" : "text-rose-600"}`}>
              {okCap ? (g <= 10 ? t("admin.settings.driveCapFree") : t("admin.settings.driveCapCost", { cost: cost.toFixed(2) })) : t("admin.settings.driveCapRange", { max: d.maxCapGb || 2000 })}
            </p>
          </div>
        );
      })()}
      <label htmlFor="drive-default" className="mt-5 block text-sm font-semibold text-slate-800">{t("admin.settings.driveDefault")}</label>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <input id="drive-default" type="number" min="0" max={d.capacityMb} dir="ltr" value={def} onChange={(e) => setDef(e.target.value)}
          className="w-32 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-center font-bold tabular-nums text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
        <span className="text-sm font-semibold text-slate-600">MB</span>
        <Button onClick={() => save({ driveDefaultMb: n })} disabled={saving || !valid}>{t("admin.settings.save")}</Button>
      </div>
      <p className={`mt-2 text-sm ${valid ? "text-slate-500" : "text-rose-600"}`}>{t("admin.settings.driveDefaultHint", { max: d.capacityMb })}</p>
    </Card>
  );
}

function SettingsTab({ toast }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [s, setS] = useState(null);
  const [saving, setSaving] = useState(false);

  const [outbound, setOutbound] = useState(null);
  useEffect(() => { adminApi.settings().then(setS).catch((e) => toast(errorText(e))); }, [toast, errorText]);
  useEffect(() => { adminApi.stats().then((st) => st.outboundLimit && setOutbound({ today: st.outboundToday || 0, limit: st.outboundLimit })).catch(() => {}); }, []);

  const save = async (patch) => {
    setSaving(true);
    try { setS(await adminApi.saveSettings(patch)); toast(t("admin.settings.saved")); } catch (e) { toast(errorText(e)); }
    setSaving(false);
  };

  if (!s) return <Spinner />;
  const a = s.announcement;
  const setA = (patch) => setS({ ...s, announcement: { ...a, ...patch } });

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.settings.title")} subtitle={t("admin.settings.subtitle")} />
      <Card className="p-5">
        <h2 className="font-bold text-slate-900">{t("admin.settings.bannerTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("admin.settings.bannerText")}</p>
        <div className="mt-5 space-y-5">
          <Toggle id="banner-enabled" checked={a.enabled} onChange={(v) => setA({ enabled: v })} label={t("admin.settings.bannerEnabled")} />
          <div>
            <label htmlFor="banner-text" className="block text-sm font-semibold text-slate-800">{t("admin.settings.bannerMessage")}</label>
            <input id="banner-text" dir="auto" value={a.text} maxLength={500} onChange={(e) => setA({ text: e.target.value })} placeholder={t("admin.settings.bannerPlaceholder")} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-surface px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
          </div>
          <fieldset>
            <legend className="text-sm font-semibold text-slate-800">{t("admin.settings.level")}</legend>
            <div className="mt-2 inline-flex rounded-xl border border-slate-300 p-1">
              {["info", "warning", "success"].map((lvl) => (
                <button key={lvl} type="button" aria-pressed={a.level === lvl} onClick={() => setA({ level: lvl })} className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${a.level === lvl ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                  {t(`admin.settings.levels.${lvl}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <p className="text-sm font-semibold text-slate-800">{t("admin.settings.preview")}</p>
            <div className={`mt-2 overflow-hidden rounded-xl ${a.enabled ? "" : "opacity-50"}`}>
              <AnnouncementBanner text={a.text || t("admin.settings.bannerPlaceholder")} level={a.level} />
            </div>
          </div>
          <Button onClick={() => save({ announcement: a })} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}{t("admin.settings.save")}</Button>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="font-bold text-slate-900">{t("admin.settings.outboundTitle")}</h2>
        <div className="mt-4 space-y-3">
          <Toggle id="outbound-enabled" checked={s.outboundEnabled} disabled={saving} onChange={(v) => save({ outboundEnabled: v })} label={t("admin.settings.outboundEnabled")} description={t("admin.settings.outboundText", { domain: BRAND.domain, limit: outbound?.limit ?? 95 })} />
          {!s.outboundConfigured && (
            <p className="rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-800">{t("admin.settings.outboundNotConfigured", { domain: BRAND.domain })}</p>
          )}
          {outbound && s.outboundConfigured && (
            <p className="text-sm tabular-nums text-slate-600">{t("admin.settings.outboundUsage", { n: outbound.today, limit: outbound.limit })}</p>
          )}
        </div>
      </Card>

      <DriveSettingsCard s={s} save={save} saving={saving} />

      <Card className="p-5">
        <h2 className="flex items-center gap-2 font-bold text-slate-900"><ShieldAlert className="h-4.5 w-4.5 text-rose-600" /> {t("admin.settings.vpnTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("admin.settings.vpnText")}</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {["off", "signup", "all"].map((m) => (
            <button key={m} type="button" aria-pressed={(s.vpnBlock || "signup") === m} disabled={saving} onClick={() => save({ vpnBlock: m })}
              className={`rounded-xl border p-3 text-start transition ${(s.vpnBlock || "signup") === m ? "border-brand-600 bg-brand-50 ring-2 ring-brand-200" : "border-slate-300 hover:border-brand-400"}`}>
              <span className="block text-sm font-bold text-slate-900">{t(`admin.settings.vpnModes.${m}.title`)}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{t(`admin.settings.vpnModes.${m}.text`)}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">{t("admin.settings.vpnNote")}</p>
      </Card>

      <Card className="p-5">
        <h2 className="flex items-center gap-2 font-bold text-slate-900"><Hourglass className="h-4.5 w-4.5 text-violet-600" /> {t("admin.settings.tempTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("admin.settings.tempText")}</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {["off", "chosen", "all"].map((m) => (
            <button key={m} type="button" aria-pressed={s.tempMode === m} disabled={saving} onClick={() => save({ tempMode: m })}
              className={`rounded-xl border p-3 text-start transition ${s.tempMode === m ? "border-brand-600 bg-brand-50 ring-2 ring-brand-200" : "border-slate-300 hover:border-brand-400"}`}>
              <span className="block text-sm font-bold text-slate-900">{t(`admin.settings.tempModes.${m}.title`)}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{t(`admin.settings.tempModes.${m}.text`)}</span>
            </button>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="font-bold text-slate-900">{t("admin.settings.signupsTitle")}</h2>
        <div className="mt-4">
          <Toggle id="signups-open" checked={s.signupsOpen} disabled={saving} onChange={(v) => save({ signupsOpen: v })} label={t("admin.settings.signupsOpen")} description={t("admin.settings.signupsText")} />
        </div>
      </Card>
      <DiscordCard toast={toast} />
      <DiscordRolesCard toast={toast} />
      <BackupCard toast={toast} />
      <WeeklyReportCard toast={toast} />
    </div>
  );
}

/* ---------- Shell ---------- */

function NotAllowed() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-dvh place-items-center bg-surface px-6 text-center">
      <div>
        <p className="font-display text-6xl font-extrabold text-slate-200">404</p>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{t("admin.notAllowedTitle")}</h1>
        <p className="mt-2 text-slate-600">{t("admin.notAllowedText")}</p>
        <Link to="/" className="mt-6 inline-flex rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white hover:bg-brand-500">{t("admin.goHome")}</Link>
      </div>
    </div>
  );
}

export default function Admin() {
  const { t, locale } = useI18n();
  const session = getSession();
  const [name, setName] = useState(() => (session?.email || "").split("@")[0]);
  const [now, setNow] = useState(() => Date.now());
  const [allowed, setAllowed] = useState(null); // null = checking
  const [tab, setTab] = useState(() => (TABS.some((x) => `#${x.id}` === window.location.hash) ? window.location.hash.slice(1) : "overview"));
  const [toastMsg, setToastMsg] = useState("");
  const [openReports, setOpenReports] = useState(0);
  const [supportUnread, setSupportUnread] = useState(0);
  const [staffOnly, setStaffOnly] = useState(false);

  useEffect(() => {
    if (!session) return;
    getMe().then((me) => {
      if (me.skin) applySkin(me.skin);
      if (me.profile?.displayName) setName(me.profile.displayName);
      const staff = !me.isAdmin && !!me.isStaff;
      setAllowed(!!me.isAdmin || staff);
      setStaffOnly(staff);
      if (staff && !STAFF_TABS.includes(tab)) setTab("support");
      if (me.isAdmin || staff) {
        adminApi.reports("open").then((r) => setOpenReports(r.open)).catch(() => {});
        adminApi.support("open").then((r) => setSupportUnread(r.unread)).catch(() => {});
      }
    }).catch(() => setAllowed(false));
  }, [session?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const original = document.title;
    document.title = `${t("admin.title")} · ${BRAND.short}`;
    return () => { document.title = original; };
  }, [t]);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(""), 3000);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const toast = useCallback((m) => setToastMsg(m), []);
  const go = (id) => { setTab(id); history.replaceState(null, "", `#${id}`); window.scrollTo(0, 0); };

  if (!session) return <Navigate to="/login" replace />;
  if (allowed === null) return <div className="min-h-dvh bg-surface"><Spinner /></div>;
  if (!allowed) return <NotAllowed />;

  const tabs = TABS.filter(({ id }) => !staffOnly || STAFF_TABS.includes(id));
  const badgeFor = (id) => (id === "support" ? supportUnread : id === "reports" ? openReports : 0);
  const alerts = supportUnread + openReports;
  const when = new Date(now);
  const railBtn = (on) => `group relative grid h-12 w-12 place-items-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${on ? "bg-white text-[#0c1440] shadow-[0_10px_24px_-6px_rgb(255_255_255/0.45)]" : "text-white/60 hover:bg-white/10 hover:text-white"}`;
  const tip = (label) => <span className="pointer-events-none absolute start-full ms-3 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">{label}</span>;
  const badge = (n, ring) => n > 0 && <span className={`absolute -top-0.5 end-0 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ${ring}`}>{n > 99 ? "99+" : n}</span>;

  return (
    <div className="adm-bg min-h-dvh">
      {/* Floating rail (computer) */}
      <nav aria-label={t("admin.v2.navLabel")} className="adm-rail fixed inset-y-5 start-5 z-30 hidden w-[74px] flex-col items-center gap-2 rounded-[40px] py-4 lg:flex">
        <Link to="/" dir="ltr" className="mb-5 grid h-12 w-12 place-items-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50" title={t("nav.home", { name: BRAND.name })}>
          <LogoMark size={38} />
        </Link>
        {tabs.map(({ id, icon: Icon }) => (
          <button key={id} type="button" onClick={() => go(id)} aria-current={tab === id ? "page" : undefined} aria-label={t(`admin.nav.${id}`)} className={railBtn(tab === id)}>
            <Icon className="h-5 w-5" aria-hidden="true" />
            {badge(badgeFor(id), "border-[#16225e]")}
            {tip(t(`admin.nav.${id}`))}
          </button>
        ))}
        <div className="flex-1" />
        <Link to="/inbox" aria-label={t("admin.backToInbox")} className={railBtn(false)}>
          <LogOut className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
          {tip(t("admin.backToInbox"))}
        </Link>
      </nav>

      <div className="lg:ps-[118px]">
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-8 sm:pt-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/inbox" className="adm-glass grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-700 lg:hidden" aria-label={t("admin.backToInbox")}>
              <ArrowLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
            </Link>
            <div className="adm-glass flex min-w-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-slate-800">
              <span dir="ltr" className="font-extrabold">{BRAND.short}</span>
              <span className="text-slate-400" aria-hidden="true">›</span>
              <span className="truncate">{t(`admin.nav.${tab}`)}</span>
              <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#3b2800]">{t(staffOnly ? "admin.staffBadge" : "admin.badge")}</span>
            </div>
            <p className="hidden items-center gap-2 text-sm text-slate-500 md:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/15" aria-hidden="true" />
              {when.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "short" })}
              <b className="font-semibold tabular-nums text-slate-900">{when.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}</b>
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Preferences compact />
            <button type="button" onClick={() => go(supportUnread || staffOnly ? "support" : "reports")} className="adm-glass relative grid h-11 w-11 place-items-center rounded-full text-slate-700" aria-label={t("admin.v2.notifications", { n: alerts })}>
              <Bell className="h-5 w-5" aria-hidden="true" />
              {badge(alerts, "border-white")}
            </button>
            <div className="adm-glass flex items-center gap-2.5 rounded-full p-1.5 sm:pe-4">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#4c68ff] to-[#8b6cf6] text-sm font-bold text-white" aria-hidden="true">{(name[0] || "?").toUpperCase()}</span>
              <span className="hidden leading-tight sm:block">
                <span className="block text-sm font-bold text-slate-900"><bdi>{name}</bdi></span>
                <span className="block text-[11px] text-slate-500">{t(staffOnly ? "admin.v2.roleStaff" : "admin.v2.roleAdmin")}</span>
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 pt-6 pb-28 sm:px-8 lg:pb-10">
          {DEMO_MODE && (
            <p className="mb-6 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-800">{t("admin.previewData")}</p>
          )}
          {!staffOnly && tab === "overview" && <Overview go={go} name={name} />}
          {!staffOnly && tab === "advisor" && <AdvisorTab />}
          {!staffOnly && tab === "users" && <UsersTab toast={toast} />}
          {!staffOnly && tab === "drive" && <DriveTab toast={toast} />}
          {!staffOnly && tab === "broadcast" && <BroadcastTab toast={toast} />}
          {!staffOnly && tab === "settings" && <SettingsTab toast={toast} />}
          {!staffOnly && tab === "look" && <LookTab toast={toast} />}
          {tab === "support" && <SupportTab toast={toast} onCount={setSupportUnread} />}
          {tab === "reports" && <ReportsTab toast={toast} onCount={setOpenReports} />}
        </main>
      </div>

      {/* Bottom bar (phone / tablet) */}
      <nav aria-label={t("admin.v2.navLabel")} className="adm-rail fixed inset-x-3 bottom-3 z-30 flex h-16 items-center justify-around rounded-full px-2 lg:hidden">
        {tabs.map(({ id, icon: Icon }) => (
          <button key={id} type="button" onClick={() => go(id)} aria-current={tab === id ? "page" : undefined} aria-label={t(`admin.nav.${id}`)}
            className={`relative grid h-11 w-11 place-items-center rounded-full transition ${tab === id ? "bg-white text-[#0c1440]" : "text-white/60"}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
            {badge(badgeFor(id), "border-[#16225e]")}
          </button>
        ))}
      </nav>

      {toastMsg && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-medium text-white shadow-lg max-lg:bottom-24">{toastMsg}</div>
      )}
    </div>
  );
}
